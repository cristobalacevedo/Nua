import os
import re
import MySQLdb

def main():
    try:
        conn = MySQLdb.connect(
            host='127.0.0.1',
            port=3306,
            user='root',
            passwd='',
            db='nua_dev'
        )
        cursor = conn.cursor()
        
        # Disable foreign key checks
        cursor.execute("SET FOREIGN_KEY_CHECKS = 0;")
        
        # Clear existing core data to avoid duplicates
        tables_to_clear = [
            'core_town', 'core_region', 'core_country',
            'properties_propertytype', 'core_bank', 'core_bankaccounttype'
        ]
        for t in tables_to_clear:
            cursor.execute(f"TRUNCATE TABLE `{t}`;")
            print(f"Truncated {t}")

        # Path to queries
        queries_dir = os.path.join(os.path.dirname(__file__), 'queries')

        # Map SQL file names to their corresponding fixes
        # file_name: (old_table, new_table)
        core_files = {
            'Country.sql': (r'`?country`?', '`core_country`'),
            'Region.sql': (r'`?region`?', '`core_region`'),
            'Town.sql': (r'`?town`?', '`core_town`'),
            'PropertyType.sql': (r'`?property_type`?', '`properties_propertytype`'),
            'Bank.sql': (r'`?bank`?', '`core_bank`'),
            'BankAccountType.sql': (r'`?bank_account_type`?', '`core_bankaccounttype`'),
        }

        for filename, (old_t, new_t) in core_files.items():
            filepath = os.path.join(queries_dir, filename)
            if not os.path.exists(filepath):
                print(f"Skipping {filename} - not found.")
                continue
                
            with open(filepath, 'r', encoding='utf-8') as f:
                sql = f.read()
            
            # Replace table name
            sql = re.sub(rf'INSERT INTO\s+{old_t}', f'INSERT INTO {new_t}', sql, flags=re.IGNORECASE)
            
            # Some files might have multiple statements or just one big insert.
            # We'll execute it directly.
            try:
                cursor.execute(sql)
                print(f"Injected {filename} into {new_t}")
            except Exception as e:
                print(f"Error injecting {filename}: {e}")

        # Now for User and Person, we'll try to update them but first delete them if they exist with those IDs
        
        # User.sql
        user_sql_path = os.path.join(queries_dir, 'User.sql')
        if os.path.exists(user_sql_path):
            with open(user_sql_path, 'r', encoding='utf-8') as f:
                sql = f.read()
            # Fix empty table name
            sql = re.sub(r'INSERT INTO ``', 'INSERT IGNORE INTO `accounts_user`', sql)
            # Fix column names
            sql = sql.replace('`created_at`', '`date_joined`')
            sql = sql.replace('`firstname`', '`first_name`')
            sql = sql.replace('`lastname`', '`last_name`')
            
            # Execute line by line because there are multiple INSERTs
            for line in sql.split(';'):
                line = line.strip()
                if line and not line.startswith('/*') and not line.startswith('--'):
                    try:
                        cursor.execute(line)
                        print("Injected a User row")
                    except Exception as e:
                        print(f"Error injecting user: {e}\nQuery: {line[:50]}...")
                        
        # Person.sql
        person_sql_path = os.path.join(queries_dir, 'Person.sql')
        if os.path.exists(person_sql_path):
            with open(person_sql_path, 'r', encoding='utf-8') as f:
                sql = f.read()
            sql = re.sub(r'INSERT INTO\s+person', 'INSERT IGNORE INTO `people_person`', sql, flags=re.IGNORECASE)
            try:
                cursor.execute(sql)
                print("Injected Person")
            except Exception as e:
                print(f"Error injecting person: {e}")

        # Re-enable foreign key checks
        cursor.execute("SET FOREIGN_KEY_CHECKS = 1;")
        
        conn.commit()
        conn.close()
        print("Data injection completed.")
        
    except Exception as e:
        print(f"Database error: {e}")

if __name__ == '__main__':
    main()
