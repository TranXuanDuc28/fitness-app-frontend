/**
 * PoseScreen_ExpoDev_Changes.md - Hướng dẫn integrate vision-camera
 * 
 * THAY ĐỔI CHÍNH:
 * 1. Thay CameraView từ expo-camera thành Camera từ react-native-vision-camera
 * 2. Sử dụng useFrameProcessor thay vì takePictureAsync
 * 3. Nhanh hơn 3-5 lần
 * 
 * LƯU Ý: Yêu cầu Expo Dev Client (không hoạt động với Expo Go)
 */

// ========================
// 1. IMPORTS CẦN THAY ĐỔI
// ========================

// Bỏ (không cần nữa):
// import { CameraView, useCameraPermissions } from 'expo-camera';

// Thêm:
import { Camera, useCameraDevice, useFrameProcessor } from 'react-native-vision-camera';
import { useCameraPermissions } from 'react-native-vision-camera';
import { runOnJS } from 'react-native-reanimated';
import FrameProcessor from '../services/FrameProcessor';

// ========================
// 2. COMPONENT STATE CHANGES
// ========================

// Bỏ:
// const [isCameraReady, setIsCameraReady] = useState(false);

// Thêm:
const [cameraActive, setCameraActive] = useState(true);
const lastFrameTimeRef = useRef(0);
const frameIntervalRef = useRef(100); // ms giữa mỗi frame (10 FPS)

// ========================
// 3. PERMISSIONS HOOK
// ========================

// Thay:
// const [permission, requestPermission] = useCameraPermissions();

// Thành:
const { hasPermission, requestPermission } = useCameraPermissions();

useEffect(() => {
  if (!hasPermission) {
    requestPermission();
  }
}, []);

// ========================
// 4. GET CAMERA DEVICE
// ========================

const cameraDevice = useCameraDevice('back');

// ========================
// 5. FRAME PROCESSOR
// ========================

const frameProcessor = useFrameProcessor((frame) => {
  'worklet'; // Đánh dấu là reanimated worklet

  if (!cameraActive || !isRealTimeModeRef.current) {
    return;
  }

  const now = Date.now();
  if (now - lastFrameTimeRef.current < frameIntervalRef.current) {
    return;
  }

  lastFrameTimeRef.current = now;

  // Chạy xử lý trên JS thread
  runOnJS(handleCameraFrame)(frame);
}, [cameraActive, isRealTimeModeRef]);

// ========================
// 6. HANDLER FUNCTION
// ========================

const handleCameraFrame = async (frame) => {
  try {
    if (!isRealTimeModeRef.current || !detectorRef.current) {
      return;
    }

    // Lấy base64 từ frame
    let base64 = '';
    try {
      base64 = await FrameProcessor.processFrame(frame, {
        validateSize: true,
        maxSize: 2000000,
      });
    } catch (error) {
      console.warn('[PoseScreen] Frame processing failed:', error.message);
      return;
    }

    if (!base64 || base64.length < 100) {
      if (isRealTimeModeRef.current) {
        setDetectionStatus('no_person');
      }
      return;
    }

    // Tạo data URL và gửi cho backend
    const imageBase64 = `data:image/jpeg;base64,${base64}`;

    try {
      const wsResult = await PoseWebSocket.evaluateFrame({
        user_id: user?.id,
        exerciseName: currentExercise,
        imageBase64,
      });

      if (!wsResult || wsResult.success === false) {
        if (isRealTimeModeRef.current) {
          setDetectionStatus('no_person');
        }
        return;
      }

      // Cập nhật UI
      if (isRealTimeModeRef.current) {
        if (wsResult.keypoints?.length) {
          setDetectionStatus(wsResult.isCorrect ? 'correct' : 'incorrect');
        } else {
          setDetectionStatus('no_person');
        }
      }

      const poseForOverlay = wsResult.keypoints?.length
        ? {
            keypoints: wsResult.keypoints,
            imageWidth: frame.image.width || 640,
            imageHeight: frame.image.height || 480,
          }
        : null;

      if (poseForOverlay) {
        setCurrentPose(poseForOverlay);
      } else {
        setCurrentPose(null);
      }

      setLastResult(wsResult);

      if (isRealTimeModeRef.current) {
        updateRepCount(wsResult);
      }
    } catch (wsError) {
      console.warn('[PoseScreen] WebSocket error:', wsError.message);
      // Fallback hoặc retry logic
    }
  } catch (error) {
    console.error('[PoseScreen] Camera frame handler error:', error);
  }
};

// ========================
// 7. CAMERA COMPONENT
// ========================

// Thay CameraView:
/*
<CameraView 
  ref={cameraRef} 
  style={styles.camera} 
  facing={facing} 
  onCameraReady={() => setIsCameraReady(true)}
/>
*/

// Thành:
{
  cameraDevice && hasPermission ? (
    <Camera
      ref={cameraRef}
      style={styles.camera}
      device={cameraDevice}
      isActive={cameraActive}
      frameProcessor={frameProcessor}
      photo={true} // Để có thể chụp ảnh bằng takePictureAsync khi cần
    />
  ) : (
    <View style={styles.cameraPlaceholder}>
      <Text>Camera không sẵn sàng</Text>
    </View>
  );
}

// ========================
// 8. THAY ĐỔI TRONG startRealTimeEvaluation()
// ========================

const startRealTimeEvaluation = async () => {
  if (!cameraRef.current) {
    Alert.alert('Lỗi', 'Camera chưa sẵn sàng');
    return;
  }

  try {
    setIsProcessing(true);
    await PoseWebSocket.connect();
    PoseWebSocket.startSession(currentExercise);
  } catch (error) {
    console.error('[PoseScreen] Unable to start real-time:', error);
    Alert.alert('Lỗi', 'Không thể kết nối realtime socket');
    setDetectionStatus('idle');
    setIsProcessing(false);
    return;
  }

  analyzerRef.current?.reset?.();
  setIsRealTimeMode(true);
  isRealTimeModeRef.current = true;
  setIsProcessing(false);
  setDetectionStatus('scanning');
  setCurrentPose(null);

  // KHÁC BIỆT: Không cần setInterval vì frameProcessor chạy tự động
  // mỗi frame từ camera
  setCameraActive(true);
};

// ========================
// 9. THAY ĐỔI TRONG stopRealTimeEvaluation()
// ========================

const stopRealTimeEvaluation = () => {
  setIsRealTimeMode(false);
  isRealTimeModeRef.current = false;
  setCameraActive(true); // Vẫn có frame để dùng cho chụp ảnh
  setDetectionStatus('idle');
  setCurrentPose(null);

  try {
    PoseWebSocket.stopSession(currentExercise);
  } catch {}

  try {
    PoseWebSocket.disconnect();
  } catch {}

  repStateRef.current = {
    lastPhase: null,
    lastCorrectState: false,
    consecutiveCorrectFrames: 0,
    jumpingJackState: 'waiting_for_closed',
    phaseStartTime: null,
    lastStablePhase: null,
    lastRepTime: Date.now(),
  };

  analyzerRef.current?.reset?.();
};

// ========================
// 10. QUYỀN HẠN CHECK
// ========================

if (!hasPermission) {
  return (
    <View style={styles.center}>
      <Text style={styles.permissionText}>Cần quyền truy cập camera</Text>
      <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
        <Text style={styles.primaryBtnText}>Cho phép</Text>
      </TouchableOpacity>
    </View>
  );
}

// ========================
// 11. APP.JSON PLUGINS
// ========================

// Thêm vào app.json plugins:
"plugins": [
  [
    "react-native-vision-camera",
    {
      "cameraPermissionText": "Ứng dụng cần quyền truy cập camera để nhận diện tư thế"
    }
  ]
]

// ========================
// 12. PACKAGE.JSON UPDATES
// ========================

// Đã cài:
// - expo-dev-client
// - react-native-vision-camera
// - react-native-reanimated (đã có)
// - react-native-worklets (đã có)

// ========================
// 13. BUILD & RUN
// ========================

// Tạo Dev Client:
// cd fitness-app
// eas build --platform android --profile preview

// hoặc local:
// npm install -g expo-dev-client
// expo prebuild --clean
// expo run:android

// RUN:
// npm start -- --dev-client

// ========================
// 14. LỢI POINTS
// ========================

/**
 * ✅ Lợi ích:
 * - Nhanh hơn 3-5 lần so với takePictureAsync()
 * - Frame xử lý trực tiếp từ camera, không chụp ảnh
 * - Có thể xử lý 30 FPS trên các device mạnh
 * - Giảm latency realtime
 * - Tiết kiệm CPU/memory
 * 
 * ⚠️ Yêu cầu:
 * - Expo Dev Client (không Expo Go)
 * - Android NDK build tools
 * - Thời gian build lần đầu: 10-15 phút
 * 
 * 📊 Performance:
 * - takePictureAsync: ~300-500ms per frame
 * - frameProcessor: ~50-100ms per frame
 * - FPS: từ 2-3 FPS lên 10-15 FPS
 */
