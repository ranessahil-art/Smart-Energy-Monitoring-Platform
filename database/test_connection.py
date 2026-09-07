import psycopg

try:
    with psycopg.connect(
        host="localhost",
        port=5432,
        dbname="iot_energy_db",
        user="postgres",
        password="RaneSahil"
    ) as connection:
        print("Connected to PostgreSQL successfully!")

except Exception as error:
    print("Connection failed:")
    print(error)