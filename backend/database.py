import psycopg


def get_connection():
    return psycopg.connect(
        host="localhost",
        port=5432,
        dbname="iot_energy_db",
        user="postgres",
        password="RaneSahil"
    )