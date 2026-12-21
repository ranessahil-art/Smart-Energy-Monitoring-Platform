from flask import Flask, request, jsonify
from flask_cors import CORS
from database import get_connection

app = Flask(__name__)
CORS(app)


def select_latest_device_for_capture(cursor):
    """Automatically enable capture for the newest registered device."""
    cursor.execute(
        "SELECT id FROM devices WHERE is_registered = TRUE ORDER BY id DESC LIMIT 1"
    )
    row = cursor.fetchone()

    if not row:
        return None

    latest_device_id = row[0]
    cursor.execute(
        """
        INSERT INTO capture_control (id, enabled, active_device_id, updated_at)
        VALUES (1, TRUE, %s, CURRENT_TIMESTAMP)
        ON CONFLICT (id) DO UPDATE
        SET enabled = TRUE,
            active_device_id = EXCLUDED.active_device_id,
            updated_at = CURRENT_TIMESTAMP
        """,
        (latest_device_id,),
    )
    return latest_device_id


def sync_capture_to_latest_device():
    """Synchronize capture when the Flask backend starts."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                latest_device_id = select_latest_device_for_capture(cursor)
        if latest_device_id is not None:
            app.logger.info("Automatic capture enabled for latest device ID %s", latest_device_id)
    except Exception:
        # Do not prevent the server from starting if the database is temporarily unavailable.
        app.logger.exception("Could not automatically select the latest capture device")


@app.route("/")
def home():
    """Simple health check to confirm that the Flask server is running."""
    return "IoT Energy Monitoring System - Backend is running!"


# ---------------------------------------------------------
# DEVICE REGISTRATION
# ---------------------------------------------------------

@app.route("/api/devices", methods=["POST"])
def add_device():
    """Register a device, or reactivate a matching deregistered device."""
    data = request.get_json(silent=True) or {}

    required_fields = ["device_name", "voltage_rating", "current_rating"]
    for field in required_fields:
        if field not in data:
            return jsonify({"error": f"Missing field: {field}"}), 400

    try:
        voltage_rating = float(data["voltage_rating"])
        current_rating = float(data["current_rating"])
        device_name = str(data["device_name"]).strip()

        if not device_name:
            return jsonify({"error": "device_name cannot be empty"}), 400
        if voltage_rating <= 0 or current_rating <= 0:
            return jsonify({"error": "Ratings must be greater than zero"}), 400

        with get_connection() as connection:
            with connection.cursor() as cursor:
                # Look for an existing device with the same name and ratings.
                cursor.execute(
                    """
                    SELECT id, is_registered
                    FROM devices
                    WHERE device_name = %s
                      AND voltage_rating = %s
                      AND current_rating = %s
                    ORDER BY id
                    LIMIT 1
                    """,
                    (device_name, voltage_rating, current_rating),
                )
                existing_device = cursor.fetchone()

                if existing_device:
                    device_id, is_registered = existing_device

                    # Registering the same device again reactivates its record.
                    if not is_registered:
                        cursor.execute(
                            """
                            UPDATE devices
                            SET is_registered = TRUE
                            WHERE id = %s
                            """,
                            (device_id,),
                        )
                        select_latest_device_for_capture(cursor)
                        return jsonify({
                            "message": "Device registered again successfully",
                            "device_id": device_id,
                        }), 200

                    select_latest_device_for_capture(cursor)
                    return jsonify({
                        "message": "Device already exists",
                        "device_id": device_id,
                    }), 200

                cursor.execute(
                    """
                    INSERT INTO devices
                        (device_name, voltage_rating, current_rating, is_registered)
                    VALUES (%s, %s, %s, TRUE)
                    RETURNING id
                    """,
                    (device_name, voltage_rating, current_rating),
                )
                device_id = cursor.fetchone()[0]
                select_latest_device_for_capture(cursor)

        return jsonify({
            "message": "Device added successfully",
            "device_id": device_id,
        }), 201

    except (TypeError, ValueError):
        return jsonify({
            "error": "Voltage and current ratings must be valid numbers",
        }), 400
    except Exception as error:
        app.logger.exception("Could not register device")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# GET REGISTERED DEVICES
# ---------------------------------------------------------

@app.route("/api/devices", methods=["GET"])
def get_devices():
    """Return registered devices only; historical readings are retained."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT id, device_name, voltage_rating, current_rating, created_at
                    FROM devices
                    WHERE is_registered = TRUE
                    ORDER BY id DESC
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
                "created_at": row[4].isoformat() if row[4] else None,
            })

        return jsonify(devices), 200

    except Exception as error:
        app.logger.exception("Could not retrieve devices")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# DEREGISTER DEVICE (SOFT DELETE)
# ---------------------------------------------------------

@app.route("/api/devices/<int:device_id>", methods=["DELETE"])
def deregister_device(device_id):
    """Deregister a device without deleting its record or sensor history."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    UPDATE devices
                    SET is_registered = FALSE
                    WHERE id = %s AND is_registered = TRUE
                    RETURNING id
                    """,
                    (device_id,),
                )
                result = cursor.fetchone()

                if not result:
                    return jsonify({
                        "error": "Device not found or already deregistered",
                    }), 404

                # Stop capture if this device was the active capture target.
                cursor.execute(
                    """
                    UPDATE capture_control
                    SET enabled = FALSE,
                        active_device_id = NULL,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = 1 AND active_device_id = %s
                    """,
                    (device_id,),
                )

        return jsonify({
            "message": "Device deregistered successfully",
            "device_id": device_id,
        }), 200

    except Exception as error:
        app.logger.exception("Could not deregister device")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# CAPTURE CONTROL
# ---------------------------------------------------------

@app.route("/api/capture", methods=["GET"])
def get_capture_configuration():
    """Return the device currently selected for data capture."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT enabled, active_device_id, updated_at
                    FROM capture_control
                    WHERE id = 1
                    """
                )
                row = cursor.fetchone()

        if not row:
            return jsonify({
                "enabled": False,
                "device_id": None,
                "updated_at": None,
            }), 200

        return jsonify({
            "enabled": row[0],
            "device_id": row[1],
            "updated_at": row[2].isoformat() if row[2] else None,
        }), 200

    except Exception as error:
        app.logger.exception("Could not retrieve capture configuration")
        return jsonify({"error": str(error)}), 500


@app.route("/api/capture", methods=["POST"])
def start_capture():
    """Enable capture for one registered device."""
    data = request.get_json(silent=True) or {}
    device_id = data.get("device_id")

    if device_id is None:
        return jsonify({"error": "Missing field: device_id"}), 400

    try:
        device_id = int(device_id)
        with get_connection() as connection:
            with connection.cursor() as cursor:
                # A device must still be registered before it can be selected.
                cursor.execute(
                    "SELECT id FROM devices WHERE id = %s AND is_registered = TRUE",
                    (device_id,),
                )
                if not cursor.fetchone():
                    return jsonify({
                        "error": "Device is not registered or does not exist",
                    }), 404

                # There is one global capture target at a time (row id = 1).
                cursor.execute(
                    """
                    INSERT INTO capture_control
                        (id, enabled, active_device_id, updated_at)
                    VALUES (1, TRUE, %s, CURRENT_TIMESTAMP)
                    ON CONFLICT (id) DO UPDATE
                    SET enabled = TRUE,
                        active_device_id = EXCLUDED.active_device_id,
                        updated_at = CURRENT_TIMESTAMP
                    """,
                    (device_id,),
                )

        return jsonify({
            "message": "Data capture enabled",
            "enabled": True,
            "device_id": device_id,
        }), 200

    except (TypeError, ValueError):
        return jsonify({"error": "device_id must be a valid integer"}), 400
    except Exception as error:
        app.logger.exception("Could not start capture")
        return jsonify({"error": str(error)}), 500


@app.route("/api/capture/stop", methods=["POST"])
def stop_capture():
    """Stop capture and clear the active device selection."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    INSERT INTO capture_control
                        (id, enabled, active_device_id, updated_at)
                    VALUES (1, FALSE, NULL, CURRENT_TIMESTAMP)
                    ON CONFLICT (id) DO UPDATE
                    SET enabled = FALSE,
                        active_device_id = NULL,
                        updated_at = CURRENT_TIMESTAMP
                    """
                )

        return jsonify({
            "message": "Data capture stopped",
            "enabled": False,
            "device_id": None,
        }), 200

    except Exception as error:
        app.logger.exception("Could not stop capture")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# RECEIVE SENSOR DATA
# ---------------------------------------------------------

@app.route("/api/sensor-data", methods=["POST"])
def receive_sensor_data():
    """Store readings only when the device is registered and selected for capture."""
    data = request.get_json(silent=True) or {}

    required_fields = [
        "device_id", "voltage", "current", "power", "energy",
        "temperature", "humidity", "status",
    ]
    for field in required_fields:
        if field not in data:
            return jsonify({"error": f"Missing field: {field}"}), 400

    valid_statuses = {"NORMAL", "WARNING", "CRITICAL"}
    status = str(data["status"]).upper()
    if status not in valid_statuses:
        return jsonify({
            "error": "Invalid status. Use NORMAL, WARNING, or CRITICAL.",
        }), 400

    try:
        device_id = int(data["device_id"])

        with get_connection() as connection:
            with connection.cursor() as cursor:
                # Reject readings from unknown or deregistered devices.
                cursor.execute(
                    "SELECT id FROM devices WHERE id = %s AND is_registered = TRUE",
                    (device_id,),
                )
                if not cursor.fetchone():
                    return jsonify({
                        "error": "Device is not registered or does not exist",
                    }), 403

                # Enforce the selected capture target on the server as well.
                cursor.execute(
                    """
                    SELECT enabled, active_device_id
                    FROM capture_control
                    WHERE id = 1
                    """
                )
                capture_row = cursor.fetchone()

                if (
                    not capture_row
                    or not capture_row[0]
                    or capture_row[1] != device_id
                ):
                    return jsonify({
                        "error": "Capture is not enabled for this device",
                    }), 403

                cursor.execute(
                    """
                    INSERT INTO sensor_readings
                        (
                            device_id, voltage, current, power, energy,
                            temperature, humidity, status
                        )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        device_id,
                        data["voltage"],
                        data["current"],
                        data["power"],
                        data["energy"],
                        data["temperature"],
                        data["humidity"],
                        status,
                    ),
                )

        return jsonify({
            "message": "Sensor data stored successfully",
            "status": status,
        }), 201

    except (TypeError, ValueError):
        return jsonify({"error": "device_id must be a valid integer"}), 400
    except Exception as error:
        app.logger.exception("Could not store sensor data")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# GET ALL SENSOR DATA
# ---------------------------------------------------------

@app.route("/api/sensor-data", methods=["GET"])
def get_sensor_data():
    """Return historical readings, including readings from deregistered devices."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT
                        sr.id, sr.timestamp, sr.device_id, d.device_name,
                        d.voltage_rating, d.current_rating, sr.voltage,
                        sr.current, sr.power, sr.energy, sr.temperature,
                        sr.humidity, sr.status
                    FROM sensor_readings sr
                    JOIN devices d ON sr.device_id = d.id
                    ORDER BY sr.timestamp DESC
                    """
                )
                rows = cursor.fetchall()

        sensor_data = []
        for row in rows:
            sensor_data.append({
                "id": row[0],
                "timestamp": row[1].isoformat() if row[1] else None,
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
                "status": row[12],
            })

        return jsonify(sensor_data), 200

    except Exception as error:
        app.logger.exception("Could not retrieve sensor data")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# GET SENSOR DATA FOR ONE DEVICE
# ---------------------------------------------------------

@app.route("/api/devices/<int:device_id>/sensor-data", methods=["GET"])
def get_device_sensor_data(device_id):
    """Return historical readings for one device, with optional time filters."""
    try:
        start_time = request.args.get("start")
        end_time = request.args.get("end")

        query = """
            SELECT
                sr.id, sr.timestamp, sr.device_id, d.device_name,
                d.voltage_rating, d.current_rating, sr.voltage,
                sr.current, sr.power, sr.energy, sr.temperature,
                sr.humidity, sr.status
            FROM sensor_readings sr
            JOIN devices d ON sr.device_id = d.id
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

        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(query, parameters)
                rows = cursor.fetchall()

        sensor_data = []
        for row in rows:
            sensor_data.append({
                "id": row[0],
                "timestamp": row[1].isoformat() if row[1] else None,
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
                "status": row[12],
            })

        return jsonify(sensor_data), 200

    except Exception as error:
        app.logger.exception("Could not retrieve device sensor data")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# GET DEREGISTERED DEVICES
# ---------------------------------------------------------

@app.route("/api/devices/deregistered", methods=["GET"])
def get_deregistered_devices():
    """List devices that can be registered again."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("""
                    SELECT id, device_name, voltage_rating,
                           current_rating, created_at
                    FROM devices
                    WHERE is_registered = FALSE
                    ORDER BY created_at DESC
                """)
                rows = cursor.fetchall()

        devices = [
            {
                "id": row[0],
                "device_name": row[1],
                "voltage_rating": row[2],
                "current_rating": row[3],
                "created_at": row[4].isoformat() if row[4] else None
            }
            for row in rows
        ]

        return jsonify(devices), 200

    except Exception as error:
        app.logger.exception("Could not retrieve deregistered devices")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# RE-REGISTER AN EXISTING DEVICE
# ---------------------------------------------------------

@app.route("/api/devices/<int:device_id>/register", methods=["POST"])
def reregister_device(device_id):
    """Reactivate an existing device without creating a duplicate."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("""
                    UPDATE devices
                    SET is_registered = TRUE
                    WHERE id = %s
                      AND is_registered = FALSE
                    RETURNING id, device_name
                """, (device_id,))

                device = cursor.fetchone()

                if not device:
                    return jsonify({
                        "error": "Device not found or already registered"
                    }), 404

        return jsonify({
            "message": "Device re-registered successfully",
            "device_id": device[0],
            "device_name": device[1]
        }), 200

    except Exception as error:
        app.logger.exception("Could not re-register device")
        return jsonify({"error": str(error)}), 500


# ---------------------------------------------------------
# RUN FLASK SERVER
# ---------------------------------------------------------

if __name__ == "__main__":
    sync_capture_to_latest_device()
    app.run(host="0.0.0.0", port=5000, debug=True)
