import psycopg

try:
    with psycopg.connect(
        host="localhost",
        port=5432,
        dbname="iot_energy_db",
        user="postgres",
        password="RaneSahil"
    ) as connection:

        with connection.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS sensor_readings (
                    id BIGSERIAL PRIMARY KEY,
                    timestamp TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    load_name VARCHAR(100),
                    voltage REAL,
                    current REAL,
                    power REAL,
                    energy REAL,
                    temperature REAL,
                    humidity REAL
                );
            """)

        connection.commit()

    print("sensor_readings table created successfully!")

except Exception as error:
    print("Error:")
    print(error)