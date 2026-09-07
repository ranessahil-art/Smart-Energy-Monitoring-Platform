from flask import Flask, request, jsonify
from flask_cors import CORS
from database import get_connection

app = Flask(__name__)
CORS(app)


@app.route("/")
def home():
    return "IoT Energy Monitoring System - Backend is running!"


# ---------------------------------------------------------
# DEVICE REGISTRATION
# ---------------------------------------------------------

@app.route("/api/devices", methods=["POST"])
def add_device():

    data = request.get_json()

    required_fields = [
        "device_name",
        "voltage_rating",
        "current_rating"
    ]

    for field in required_fields:
        if field not in data:
            return jsonify({
                "error": f"Missing field: {field}"
            }), 400

    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:

                cursor.execute(
                    """
                    SELECT id
                    FROM devices
                    WHERE device_name = %s
                      AND voltage_rating = %s
                      AND current_rating = %s
                    """,
                    (
                        data["device_name"],
                        data["voltage_rating"],
                        data["current_rating"]
                    )
                )

                existing_device = cursor.fetchone()

                if existing_device:
                    return jsonify({
                        "message": "Device already exists",
                        "device_id": existing_device[0]
                    }), 200

                cursor.execute(
                    """
                    INSERT INTO devices
                    (device_name, voltage_rating, current_rating)
                    VALUES (%s, %s, %s)
                    RETURNING id
                    """,
                    (
                        data["device_name"],
                        data["voltage_rating"],
                        data["current_rating"]
                    )
                )

                device_id = cursor.fetchone()[0]

        return jsonify({
            "message": "Device added successfully",
            "device_id": device_id
        }), 201

    except Exception as error:
        return jsonify({
            "error": str(error)
        }), 500


# ---------------------------------------------------------
# GET ALL DEVICES
# ---------------------------------------------------------

@app.route("/api/devices", methods=["GET"])
def get_devices():

    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:

                cursor.execute(
                    """
                    SELECT
                        id,
                        device_name,
                        voltage_rating,
                        current_rating,
                        created_at
                    FROM devices
                    ORDER BY created_at DESC
                    """
                )

                rows = cursor.fetchall()

        devices = []

        for row in rows:
            devices.append({
                "id": row[0],
                "device_name": row[1],
                "voltage_rating": row[2],
                "current_rating": row[3],
                "created_at": row[4].isoformat()
            })

        return jsonify(devices), 200

    except Exception as error:
        return jsonify({
            "error": str(error)
        }), 500


# ---------------------------------------------------------
# RECEIVE SENSOR DATA
# ---------------------------------------------------------

@app.route("/api/sensor-data", methods=["POST"])
def receive_sensor_data():

    data = request.get_json()

    required_fields = [
        "device_id",
        "voltage",
        "current",
        "power",
        "energy",
        "temperature",
        "humidity",
        "status"
    ]

    for field in required_fields:
        if field not in data:
            return jsonify({
                "error": f"Missing field: {field}"
            }), 400

    # Accept only valid status values
    valid_statuses = [
        "NORMAL",
        "WARNING",
        "CRITICAL"
    ]

    status = str(data["status"]).upper()

    if status not in valid_statuses:
        return jsonify({
            "error": "Invalid status. Use NORMAL, WARNING, or CRITICAL."
        }), 400

    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:

                cursor.execute(
                    """
                    INSERT INTO sensor_readings
                    (
                        device_id,
                        voltage,
                        current,
                        power,
                        energy,
                        temperature,
                        humidity,
                        status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        data["device_id"],
                        data["voltage"],
                        data["current"],
                        data["power"],
                        data["energy"],
                        data["temperature"],
                        data["humidity"],
                        status
                    )
                )

        return jsonify({
            "message": "Sensor data stored successfully",
            "status": status
        }), 201

    except Exception as error:
        return jsonify({
            "error": str(error)
        }), 500


# ---------------------------------------------------------
# GET SENSOR DATA
# ---------------------------------------------------------

@app.route("/api/sensor-data", methods=["GET"])
def get_sensor_data():

    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:

                cursor.execute(
                    """
                    SELECT
                        sr.id,
                        sr.timestamp,
                        sr.device_id,
                        d.device_name,
                        d.voltage_rating,
                        d.current_rating,
                        sr.voltage,
                        sr.current,
                        sr.power,
                        sr.energy,
                        sr.temperature,
                        sr.humidity,
                        sr.status
                    FROM sensor_readings sr
                    JOIN devices d
                        ON sr.device_id = d.id
                    ORDER BY sr.timestamp DESC
                    """
                )

                rows = cursor.fetchall()

        sensor_data = []

        for row in rows:
            sensor_data.append({
                "id": row[0],
                "timestamp": row[1].isoformat(),
                "device_id": row[2],
                "device_name": row[3],
                "voltage_rating": row[4],
                "current_rating": row[5],
                "voltage": row[6],
                "current": row[7],
                "power": row[8],
                "energy": row[9],
                "temperature": row[10],
                "humidity": row[11],
                "status": row[12]
            })

        return jsonify(sensor_data), 200

    except Exception as error:
        return jsonify({
            "error": str(error)
        }), 500


# ---------------------------------------------------------
# GET SENSOR DATA FOR A SPECIFIC DEVICE
# ---------------------------------------------------------

@app.route("/api/devices/<int:device_id>/sensor-data", methods=["GET"])
def get_device_sensor_data(device_id):

    try:
        start_time = request.args.get("start")
        end_time = request.args.get("end")

        with get_connection() as connection:
            with connection.cursor() as cursor:

                query = """
                    SELECT
                        sr.id,
                        sr.timestamp,
                        sr.device_id,
                        d.device_name,
                        d.voltage_rating,
                        d.current_rating,
                        sr.voltage,
                        sr.current,
                        sr.power,
                        sr.energy,
                        sr.temperature,
                        sr.humidity,
                        sr.status
                    FROM sensor_readings sr
                    JOIN devices d
                        ON sr.device_id = d.id
                    WHERE sr.device_id = %s
                """

                parameters = [device_id]

                if start_time:
                    query += " AND sr.timestamp >= %s"
                    parameters.append(start_time)

                if end_time:
                    query += " AND sr.timestamp <= %s"
                    parameters.append(end_time)

                query += " ORDER BY sr.timestamp DESC"

                cursor.execute(
                    query,
                    parameters
                )

                rows = cursor.fetchall()

        sensor_data = []

        for row in rows:
            sensor_data.append({
                "id": row[0],
                "timestamp": row[1].isoformat(),
                "device_id": row[2],
                "device_name": row[3],
                "voltage_rating": row[4],
                "current_rating": row[5],
                "voltage": row[6],
                "current": row[7],
                "power": row[8],
                "energy": row[9],
                "temperature": row[10],
                "humidity": row[11],
                "status": row[12]
            })

        return jsonify(sensor_data), 200

    except Exception as error:
        return jsonify({
            "error": str(error)
        }), 500


# ---------------------------------------------------------
# RUN FLASK SERVER
# ---------------------------------------------------------

if __name__ == "__main__":
    app.run(debug=True)