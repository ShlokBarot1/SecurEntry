import os
import time
from supabase import create_client, Client
from dotenv import load_dotenv
from concurrent.futures import ThreadPoolExecutor
from thefuzz import fuzz

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")

# Asynchronous executor for non-blocking database calls
executor = ThreadPoolExecutor(max_workers=4)

# Local Edge Cache
local_vehicles_cache = {}

def get_db_client():
    if not SUPABASE_URL or not SUPABASE_KEY:
        print("WARNING: Supabase credentials not found in .env.")
        return None
    try:
        return create_client(SUPABASE_URL, SUPABASE_KEY)
    except Exception as e:
        print(f"Failed to initialize Supabase client: {e}")
        return None

client = get_db_client()

def sync_local_cache():
    """Downloads the vehicles table into local memory for 0ms latency lookups."""
    global local_vehicles_cache
    if not client:
        return
    try:
        print("Syncing database to local edge cache...")
        response = client.table("vehicles").select("*").execute()
        if response.data:
            local_vehicles_cache = {v['license_plate']: v for v in response.data}
            print(f"Successfully loaded {len(local_vehicles_cache)} vehicles into edge cache.")
    except Exception as e:
        print(f"Failed to sync local cache: {e}")

# Initial sync on startup
sync_local_cache()

def verify_vehicle(plate_text):
    """
    Checks if the license plate exists using Edge Cache and Fuzzy Matching.
    Returns True if authorized, False otherwise.
    """
    global local_vehicles_cache
    
    # 1. Exact match in cache
    if plate_text in local_vehicles_cache:
        vehicle = local_vehicles_cache[plate_text]
        return vehicle.get('is_active', True)
        
    # 2. Fuzzy match in cache (Levenshtein Distance)
    for registered_plate, vehicle in local_vehicles_cache.items():
        # If the strings are very similar (e.g., 1 char off)
        if fuzz.ratio(plate_text, registered_plate) >= 85:
            print(f"FUZZY MATCH: {plate_text} -> Auto-corrected to {registered_plate}")
            return vehicle.get('is_active', True)
            
    # 3. Fallback to Supabase (in case cache missed a recent web update)
    if client:
        try:
            response = client.table("vehicles").select("*").eq("license_plate", plate_text).execute()
            if response.data and len(response.data) > 0:
                vehicle = response.data[0]
                local_vehicles_cache[plate_text] = vehicle # Update cache
                return vehicle.get('is_active', True)
        except Exception as e:
            pass
            
    return False

def add_vehicle(plate_text, owner_name="Unknown Registration", flat_number="N/A", contact_number=None, vehicle_type="Car"):
    """Adds a new vehicle to the database and local cache."""
    if not client:
        return False
    try:
        data = {
            "license_plate": plate_text,
            "owner_name": owner_name,
            "flat_number": flat_number,
            "contact_number": contact_number,
            "vehicle_type": vehicle_type,
            "is_active": True
        }
        try:
            client.table("vehicles").insert(data).execute()
        except Exception as inner_e:
            client.table("vehicles").insert({"license_plate": plate_text}).execute()
            
        local_vehicles_cache[plate_text] = data
        return True
    except Exception as e:
        print(f"Database error while adding vehicle: {e}")
        return False

def _async_log_access(plate_text, status, confidence_score, gate_id, direction):
    """Internal function to handle the actual DB insert in a background thread."""
    if not client:
        return
    try:
        log_data = {
            "license_plate": plate_text,
            "status": status,
            "confidence_score": confidence_score,
            "gate_id": gate_id,
            "direction": direction
        }
        try:
            client.table("access_logs").insert(log_data).execute()
        except Exception:
            client.table("access_logs").insert({"license_plate": plate_text, "status": status}).execute()
    except Exception as e:
        print(f"Background DB error: {e}")

def log_access(plate_text, status, confidence_score=None, gate_id="MAIN_GATE_1", direction="ENTRY"):
    """
    Asynchronously logs the access attempt so the video stream never stutters.
    """
    executor.submit(_async_log_access, plate_text, status, confidence_score, gate_id, direction)
    return True

