import os
from supabase import create_client
from dotenv import load_dotenv

load_dotenv()

url = os.getenv("SUPABASE_URL")
key = os.getenv("SUPABASE_KEY")

print(f"Testing connection to: {url}")
# Hide most of the key for security in logs
print(f"Using key starting with: {key[:15]}...")

try:
    supabase = create_client(url, key)
    # Try a simple select to see if it works
    print("Attempting to select from 'vehicles'...")
    response = supabase.table("vehicles").select("*").limit(1).execute()
    print("Success!")
    print(f"Data: {response.data}")
except Exception as e:
    print(f"Failed! Error: {e}")
