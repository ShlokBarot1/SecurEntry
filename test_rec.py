from paddleocr import TextRecognition
import numpy as np

try:
    rec = TextRecognition(device='cpu')
    print("Initialized TextRecognition")
    
    # Create a dummy image (100x30 black image)
    dummy_img = np.zeros((30, 100, 3), dtype=np.uint8)
    
    # Predict
    result = rec.predict(dummy_img)
    print(f"Result type: {type(result)}")
    print(f"Result: {result}")
    
    # Result in PaddleX is usually a generator or a list of Result objects
    for r in result:
        print(f"Item: {r}")
        # Let's check what's inside r
        if hasattr(r, 'json'):
            print(f"JSON: {r.json}")
except Exception as e:
    print(f"Error: {e}")
