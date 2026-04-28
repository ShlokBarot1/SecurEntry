import os
import cv2
import numpy as np
import math
import re
from datetime import datetime, timedelta
from ultralytics import YOLO
from paddleocr import TextRecognition
from database import verify_vehicle, add_vehicle, log_access
from flask import Flask, Response, jsonify, request
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

os.environ["KMP_DUPLICATE_LIB_OK"] = "TRUE"

# 1. Initialize Paths & Models
MODEL_PATH = r"C:\Users\barot\OneDrive\Desktop\sem 6\CV Project\runs\detect\runs\train\anpr_model8\weights\best.pt"
VIDEO_PATH = r"C:\Users\barot\OneDrive\Desktop\sem 6\Boom Sight\License-Plate-Extraction-Save-Data-to-SQL-Database-main\data\carLicence1.mp4"

print("Loading YOLO model...")
model = YOLO(MODEL_PATH)
classNames = ["License"] # Update if your YOLO model has different class names

print("Loading Text Recognition Model...")
ocr = TextRecognition(model_name="en_PP-OCRv5_mobile_rec", device="cpu")

# Set to 0 for live laptop webcam, or keep VIDEO_PATH for testing
cap = cv2.VideoCapture(0) 

# Cooldowns to avoid spamming the database or screen
recent_verifications = {}
VERIFICATION_COOLDOWN = timedelta(seconds=10)

# Track the most recent unknown plate for the "Add" functionality
last_unknown_plate = None

def clean_ocr_text(text):
    """Clean up the OCR text to extract only alphanumeric characters."""
    pattern = re.compile(r'[\W]')
    text = pattern.sub('', text)
    text = text.replace("???", "")
    text = text.replace("O", "0") # Common misread correction
    return text.upper()

def do_ocr_on_crop(frame, x1, y1, x2, y2):
    """Run PaddleOCR on the bounding box region and return text and confidence."""
    h, w, _ = frame.shape
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w, x2), min(h, y2)
    
    crop = frame[y1:y2, x1:x2]
    if crop.size == 0:
        return "", 0.0
        
    result = ocr.predict(crop)
    text = ""
    scores = []
    for r in result:
        score = r.get('rec_score', 0)
        if score > 0.60:
            text += r.get('rec_text', "")
            scores.append(score)
            
    avg_score = sum(scores)/len(scores) if scores else 0.0
    return clean_ocr_text(text), round(avg_score, 2)

def generate_frames():
    global last_unknown_plate
    print("Starting SecurEntry video stream to Web App...")
    
    while True:
        ret, frame = cap.read()
        if not ret:
            print("End of video stream or cannot read video.")
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            continue
            
        frame = cv2.resize(frame, (1020, 600))
        current_time = datetime.now()
        
        results = model.predict(frame, conf=0.45, verbose=False)
        
        for result in results:
            boxes = result.boxes
            for box in boxes:
                x1, y1, x2, y2 = box.xyxy[0]
                x1, y1, x2, y2 = int(x1), int(y1), int(x2), int(y2)
                
                cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 0, 0), 2)
                
                plate_text, confidence = do_ocr_on_crop(frame, x1, y1, x2, y2)
                
                if len(plate_text) >= 4:
                    if plate_text not in recent_verifications or \
                       (current_time - recent_verifications[plate_text]['time']) > VERIFICATION_COOLDOWN:
                        
                        is_verified = verify_vehicle(plate_text)
                        
                        if is_verified:
                            status = "GRANTED"
                            print(f"[{plate_text}] ACCESS GRANTED (Conf: {confidence}) - BOOM BARRIER OPENING")
                        else:
                            status = "DENIED"
                            print(f"[{plate_text}] ACCESS DENIED (Conf: {confidence}) - BOOM BARRIER CLOSED")
                            last_unknown_plate = plate_text
                            
                        log_access(plate_text, status, confidence_score=confidence)
                        
                        recent_verifications[plate_text] = {
                            'time': current_time,
                            'status': status
                        }
                    
        ret, buffer = cv2.imencode('.jpg', frame)
        frame_bytes = buffer.tobytes()
        yield (b'--frame\r\n'
               b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')

@app.route('/video_feed')
def video_feed():
    return Response(generate_frames(), mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/get_unknown', methods=['GET'])
def get_unknown():
    return jsonify({"plate": last_unknown_plate})

@app.route('/add_vehicle_manual', methods=['POST'])
def add_vehicle_manual():
    global last_unknown_plate
    data = request.json
    plate = data.get("plate", "").upper()
    owner = data.get("owner_name", "Unknown")
    flat = data.get("flat_number", "N/A")
    contact = data.get("contact_number", "")
    v_type = data.get("vehicle_type", "Car")
    
    if not plate:
        return jsonify({"success": False, "message": "Plate is required."})
        
    print(f"Adding {plate} to database via Web UI Manual Entry...")
    success = add_vehicle(plate, owner_name=owner, flat_number=flat, contact_number=contact, vehicle_type=v_type)
    
    if success:
        if last_unknown_plate == plate:
            last_unknown_plate = ""
        # Update cache immediately so it opens next frame
        recent_verifications[plate] = {
            'time': datetime.now(),
            'status': 'GRANTED'
        }
        return jsonify({"success": True, "message": f"Successfully registered {plate}!"})
    
    return jsonify({"success": False, "message": "Failed to add to database. Schema error or duplicate."})

if __name__ == "__main__":
    print("SecurEntry Streamer Running on http://localhost:5000")
    app.run(host='0.0.0.0', port=5000, debug=False, threaded=True)

