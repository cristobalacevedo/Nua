import MySQLdb
import os

try:
    conn = MySQLdb.connect(
        host='127.0.0.1',
        port=3306,
        user='root',
        passwd='1234',
        db='nua_dev'
    )
    print("Connection successful with password 1234")
    conn.close()
except Exception as e:
    print(f"Connection failed with password 1234: {e}")

