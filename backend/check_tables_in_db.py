import MySQLdb
import os

try:
    conn = MySQLdb.connect(
        host='127.0.0.1',
        port=3306,
        user='root',
        passwd='',
        db='nua_dev'
    )
    cursor = conn.cursor()
    
    # Check count for core tables with Django prefixes
    core_tables = [
        'core_country', 'core_region', 'core_town', 
        'properties_propertytype', 'core_bank', 'core_bankaccounttype',
        'accounts_user', 'people_person'
    ]
    print("Row counts:")
    for ct in core_tables:
        try:
            cursor.execute(f"SELECT COUNT(*) FROM `{ct}`;")
            count = cursor.fetchone()[0]
            print(f"{ct}: {count}")
        except Exception as e:
            print(f"{ct}: Error - {e}")
            
    conn.close()
except Exception as e:
    print(f"Connection failed: {e}")
