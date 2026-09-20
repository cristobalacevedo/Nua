import requests
from datetime import date

def get_uf_value():
    """
    Fetches the current UF value from a public API.
    """
    try:
        # Using mindicador.cl API
        response = requests.get('https://mindicador.cl/api/uf', timeout=5)
        if response.status_code == 200:
            data = response.json()
            return data['serie'][0]['valor']
    except Exception as e:
        print(f"Error fetching UF value: {e}")
    return None
