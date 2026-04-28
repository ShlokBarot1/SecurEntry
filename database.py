import os
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")

def get_db_client():
    if not SUPABASE_URL or not SUPABASE_KEY:
        print("WARNING: Supabase credentials not found in .env.")
        return None
    try:
        return create_client(SUPABASE_URL, SUPABASE_KEY)
    except Exception as e:
        print(f"Failed to initialize Supabase client: {e}")
        return None

# Global client instance
client = get_db_client()

def verify_vehicle(plate_text):
    """
    Checks if the license plate exists in the 'vehicles' table AND is active.
    Returns True if authorized, False otherwise.
    """
    if not client:
        return False
        
    try:
        response = client.table("vehicles").select("*").eq("license_plate", plate_text).execute()
        if response.data and len(response.data) > 0:
            vehicle = response.data[0]
            # Check if the vehicle is actively permitted
            if vehicle.get('is_active', True):
                return True
            else:
                print(f"Vehicle {plate_text} found but marked as INACTIVE.")
                return False
        return False
    except Exception as e:
        print(f"Database error during verification: {e}")
        return False

def add_vehicle(plate_text, owner_name="Unknown Registration", flat_number="N/A", contact_number=None, vehicle_type="Car"):
    """
    Adds a new vehicle to the database with optional real-world details.
    """
    if not client:
        return False
        
    try:
        # Check if exists first to avoid duplicate errors
        response = client.table("vehicles").select("*").eq("license_plate", plate_text).execute()
        if response.data and len(response.data) > 0:
            print(f"Vehicle {plate_text} already exists.")
            return True
            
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
            print(f"Schema mismatch detected (did you run the SQL?). Falling back to basic insert. Error: {inner_e}")
            client.table("vehicles").insert({"license_plate": plate_text}).execute()
            
        return True
    except Exception as e:
        print(f"Database error while adding vehicle: {e}")
        return False

def log_access(plate_text, status, confidence_score=None, gate_id="MAIN_GATE_1", direction="ENTRY"):
    """
    Logs the access attempt in 'access_logs' table with extended auditing details.
    Status should be 'GRANTED' or 'DENIED'.
    """
    if not client:
        return False
        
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
        except Exception as inner_e:
            print(f"Schema mismatch in access_logs (PGRST204). Falling back to basic log. Error: {inner_e}")
            client.table("access_logs").insert({
                "license_plate": plate_text,
                "status": status
            }).execute()
        return True
    except Exception as e:
        print(f"Database error while logging access: {e}")
        return False
