// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import {ScrollView, View, Text, StyleSheet, TouchableOpacity, Image, ActivityIndicator, Alert, Modal, Dimensions } from 'react-native';
// import { CameraView, useCameraPermissions } from 'expo-camera';
// import * as ImagePicker from 'expo-image-picker';
// import { Ionicons as Icon } from '@expo/vector-icons';
// import { useRoute, useNavigation } from '@react-navigation/native';
// import { poseAPI, videoAnalysisAPI } from '../services/api';
// import PoseWebSocket from '../services/poseWebSocket';
// import * as Asset from 'expo-asset';
// // import { initPoseRACSession, runPoseRAC } from '../services/poseracOrt';
// import { useAuth } from '../context/AuthContext';
// import PoseVisualization from '../components/PoseVisualization';
// import VideoPlayer from '../components/VideoPlayer';
// import { colors } from '../theme/colors';
// import '@tensorflow/tfjs-react-native';
// import * as tf from '@tensorflow/tfjs';
// import * as poseDetection from '@tensorflow-models/pose-detection';
// import * as jpeg from 'jpeg-js';
// import { Buffer } from 'buffer';
// import * as ImageManipulator from 'expo-image-manipulator';
// //import * as FileSystem from 'expo-file-system';
// import * as FileSystem from 'expo-file-system/legacy';
// import PoseAnalyzer from '../components/PoseDetector';
// // Helper: detect mime type from a base64 string prefix. Common prefixes:
// // PNG -> "iVBOR" (base64 of 0x89 0x50 0x4E 0x47)
// // JPEG -> "/9j/" (base64 of 0xFF 0xD8)
// function detectMimeFromBase64(b64) {
//   if (!b64 || typeof b64 !== 'string') return 'image/jpeg';
//   const p = b64.substring(0, 6);
//   if (p.startsWith('iVBOR')) return 'image/png';
//   if (p.startsWith('/9j/')) return 'image/jpeg';
//   return 'image/jpeg';
// }

// // Convert a PNG base64 string to JPEG base64 using expo-image-manipulator.
// // Returns the converted JPEG base64 string, or throws on failure.
// async function convertBase64PngToJpeg(pngBase64) {
//   if (!pngBase64 || typeof pngBase64 !== 'string') throw new Error('Invalid base64 input');
//   const encodingOption = FileSystem.EncodingType?.Base64 || 'base64';
//   const tmpPng = `${FileSystem.cacheDirectory}tmp_png_${Date.now()}.png`;
//   try {
//     // write png
//     await FileSystem.writeAsStringAsync(tmpPng, pngBase64, { encoding: encodingOption });
//     const converted = await ImageManipulator.manipulateAsync(
//       tmpPng,
//       [],
//       { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG } // High quality (0.95) to preserve pose details
//     );
//     const jpegBase64 = await FileSystem.readAsStringAsync(converted.uri, { encoding: encodingOption });
//     // cleanup
//     FileSystem.deleteAsync(tmpPng, { idempotent: true }).catch(() => {});
//     FileSystem.deleteAsync(converted.uri, { idempotent: true }).catch(() => {});
//     return jpegBase64;
//   } catch (err) {
//     // attempt cleanup
//     FileSystem.deleteAsync(tmpPng, { idempotent: true }).catch(() => {});
//     throw err;
//   }
// }

// import PoseOverlay from '../components/PoseOverlay';

// if (typeof global.Buffer === 'undefined') {
//   global.Buffer = Buffer;
// }

// const PoseScreen = () => {
//   const route = useRoute();
//   const navigation = useNavigation();
//   const cameraRef = useRef(null);
//   const [permission, requestPermission] = useCameraPermissions();
//   const [isProcessing, setIsProcessing] = useState(false);
//   const [lastResult, setLastResult] = useState(null);
//   const [previewUri, setPreviewUri] = useState(null);
//   const [facing, setFacing] = useState('back');
//   const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
//   const [originalImageDimensions, setOriginalImageDimensions] = useState({ width: 0, height: 0 });
//   const [currentExercise, setCurrentExercise] = useState(route.params?.exerciseName || 'squat');
//   const [exerciseTitle, setExerciseTitle] = useState(route.params?.exerciseTitle || 'Squat');
//   const [isZoomed, setIsZoomed] = useState(false);
//   const [zoomImageDimensions, setZoomImageDimensions] = useState({ width: 0, height: 0 });
//   const [isRealTimeMode, setIsRealTimeMode] = useState(false);
//   const [localModelReady, setLocalModelReady] = useState(false);
//   const [realTimeInterval, setRealTimeInterval] = useState(null);
//   const isRealTimeModeRef = useRef(false);
//   const [repCount, setRepCount] = useState(0);
//   const [videoUri, setVideoUri] = useState(null);
//   const [isVideoMode, setIsVideoMode] = useState(false);
//   const [lastVideoResult, setLastVideoResult] = useState(null);
//   const [isCameraReady, setIsCameraReady] = useState(false);
//   const detectorRef = useRef(null);
//   const detectorInitPromiseRef = useRef(null);
//   const [isTfReady, setIsTfReady] = useState(false);
//   const [currentPose, setCurrentPose] = useState(null);
//   const analyzerRef = useRef(new PoseAnalyzer(currentExercise));
//   const lastPreviewUpdateRef = useRef(0);
//   const isProcessingFrameRef = useRef(false);
//   const lastCaptureTimeRef = useRef(0);
//   const [isFrameVisible, setIsFrameVisible] = useState(false);
//   const repStateRef = useRef({
//     lastPhase: null, // 'up', 'down', 'middle'
//     lastCorrectState: false,
//     consecutiveCorrectFrames: 0,
//     // Jumping jack specific state machine
//     jumpingJackState: 'waiting_for_closed', // State machine: 'waiting_for_closed' -> 'closed' -> 'spread' -> 'closed' = 1 rep
//     phaseStartTime: null,      // Timestamp when current phase started
//     lastStablePhase: null,     // Last stable phase (not middle)
//     lastRepTime: Date.now(),   // Timestamp of last rep count (for debouncing)
//   });
//   const [detectionStatus, setDetectionStatus] = useState('idle'); // 'idle', 'scanning', 'detected', 'no_person', 'incorrect', 'correct'
//   const { user } = useAuth();

//   const initializePoseDetector = useCallback(async () => {
//     if (detectorRef.current) {
//       return detectorRef.current;
//     }

//     if (detectorInitPromiseRef.current) {
//       return detectorInitPromiseRef.current;
//     }

//     detectorInitPromiseRef.current = (async () => {
//       try {
//         // Initialize TensorFlow.js for React Native
//         await tf.ready();

//         if (!isTfReady) {
//           // Try to set backend, but don't fail if GL backend has issues
//           // CPU backend will work fine for pose detection
//           const backendPriority = ['cpu']; // Start with CPU to avoid GL issues
//           let backendSet = false;
          
//           for (const backend of backendPriority) {
//             try {
//               const didSet = await tf.setBackend(backend);
//               if (didSet) {
//                 await tf.ready();
//                 console.log(`[PoseScreen] TensorFlow backend set to: ${backend}`);
//                 backendSet = true;
//                 break;
//               }
//             } catch (backendError) {
//               console.warn(`[PoseScreen] Unable to set TF backend to ${backend}:`, backendError.message);
//               // Continue to try CPU
//             }
//           }

//           if (!backendSet) {
//             // Force CPU backend as fallback
//             try {
//               await tf.setBackend('cpu');
//               await tf.ready();
//               console.log('[PoseScreen] Using CPU backend for TensorFlow');
//             } catch (cpuError) {
//               console.error('[PoseScreen] Failed to set CPU backend:', cpuError);
//               throw new Error('Unable to initialize TensorFlow.js');
//             }
//           }

//           setIsTfReady(true);
//         }

//         console.log('[PoseScreen] Creating pose detector...');
//         const detector = await poseDetection.createDetector(
//           poseDetection.SupportedModels.MoveNet,
//           {
//             modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
//           }
//         );

//         console.log('[PoseScreen] Pose detector initialized successfully');
//         detectorRef.current = detector;
//         return detector;
//       } catch (error) {
//         console.error('[PoseScreen] Failed to initialize pose detector:', error);
//         throw error;
//       } finally {
//         detectorInitPromiseRef.current = null;
//       }
//     })();

//     return detectorInitPromiseRef.current;
//   }, [isTfReady]);

//   // Convert detected keypoints to Float32Array length=99 (33 keypoints x 3)
//   const keypointsToInputVector = (detectedKeypoints = [], imageSize = { width: 1, height: 1 }) => {
//     // List of 33 MediaPipe pose keypoint names expected by PoseRAC
//     const mpNames = [
//       'nose','left_eye_inner','left_eye','left_eye_outer','right_eye_inner','right_eye','right_eye_outer',
//       'left_ear','right_ear','mouth_left','mouth_right','left_shoulder','right_shoulder','left_elbow','right_elbow',
//       'left_wrist','right_wrist','left_pinky','right_pinky','left_index','right_index','left_thumb','right_thumb',
//       'left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle','left_heel','right_heel',
//       'left_foot_index','right_foot_index'
//     ];

//     // Build a map by name for quick lookup
//     const kpMap = (detectedKeypoints || []).reduce((acc, kp) => {
//       if (kp && kp.name) acc[kp.name.toLowerCase()] = kp;
//       return acc;
//     }, {});

//     const arr = new Float32Array(mpNames.length * 3);
//     for (let i = 0; i < mpNames.length; i++) {
//       const name = mpNames[i];
//       const kp = kpMap[name];
//       const offset = i * 3;
//       if (kp) {
//         arr[offset] = (imageSize.width > 0) ? (kp.x / imageSize.width) : kp.x;
//         arr[offset + 1] = (imageSize.height > 0) ? (kp.y / imageSize.height) : kp.y;
//         arr[offset + 2] = kp.score ?? 0;
//       } else {
//         arr[offset] = 0;
//         arr[offset + 1] = 0;
//         arr[offset + 2] = 0;
//       }
//     }

//     return arr;
//   };


//   const processPoseFrame = useCallback(async (photo) => {
//     if (!photo?.base64 || !detectorRef.current) {
//       return null;
//     }

//     // Validate base64 string
//     const base64String = photo.base64.trim();
//     if (!base64String || base64String.length === 0) {
//       return null;
//     }

//     // Check if base64 string looks valid (basic check)
//     if (!/^[A-Za-z0-9+/=]+$/.test(base64String)) {
//       console.warn('[PoseScreen] Invalid base64 format');
//       return null;
//     }

//     let rawImageData;
//     try {
//       const imageBuffer = Buffer.from(base64String, 'base64');
      
//       // Validate buffer has minimum size
//       if (imageBuffer.length < 10) {
//         console.warn('[PoseScreen] Image buffer too small');
//         return null;
//       }
      
//       // Check image format by magic bytes
//       const isJPEG = imageBuffer[0] === 0xFF && imageBuffer[1] === 0xD8;
//       const isPNG = imageBuffer[0] === 0x89 && imageBuffer[1] === 0x50;
      
//       let jpegBuffer = imageBuffer;
      
//       // If PNG, convert to JPEG using expo-image-manipulator
//       if (isPNG) {
//         try {
//           // Save base64 to temporary file
//           const tempPngUri = `${FileSystem.cacheDirectory}temp_${Date.now()}_${Math.random().toString(36).substring(7)}.png`;
//           const encodingOption = (FileSystem.EncodingType && FileSystem.EncodingType.Base64) 
//             ? { encoding: FileSystem.EncodingType.Base64 }
//             : { encoding: 'base64' };
          
//           // Write PNG file
//           await FileSystem.writeAsStringAsync(tempPngUri, base64String, encodingOption);
          
//           // Convert PNG to JPEG
//           const manipulatedImage = await ImageManipulator.manipulateAsync(
//             tempPngUri,
//             [], // No transformations needed
//             { 
//               compress: 0.8,
//               format: ImageManipulator.SaveFormat.JPEG 
//             }
//           );
          
//           // Read the converted JPEG as base64
//           const jpegBase64 = await FileSystem.readAsStringAsync(manipulatedImage.uri, encodingOption);
//           jpegBuffer = Buffer.from(jpegBase64, 'base64');
          
//           // Clean up temporary files (async, don't wait)
//           FileSystem.deleteAsync(tempPngUri, { idempotent: true }).catch(() => {});
//           FileSystem.deleteAsync(manipulatedImage.uri, { idempotent: true }).catch(() => {});
          
//           // Verify it's now JPEG
//           if (jpegBuffer[0] !== 0xFF || jpegBuffer[1] !== 0xD8) {
//             console.warn('[PoseScreen] PNG to JPEG conversion failed - invalid JPEG header after conversion');
//             return null;
//           }
//         } catch (conversionError) {
//           // Skip frame if conversion fails (to avoid blocking real-time processing)
//           return null;
//         }
//       } else if (!isJPEG) {
//         // Neither JPEG nor PNG - unsupported format
//         console.warn('[PoseScreen] Unsupported image format, first bytes:', 
//           `0x${imageBuffer[0].toString(16).padStart(2, '0')}`, 
//           `0x${imageBuffer[1].toString(16).padStart(2, '0')}`);
//         return null;
//       }
      
//       // Decode JPEG (either original or converted from PNG)
//       rawImageData = jpeg.decode(jpegBuffer, { useTArray: true });
//     } catch (error) {
//       // Silently skip invalid frames in real-time mode to avoid spam
//       if (error.message && error.message.includes('SOI not found')) {
//         // This is expected sometimes with rapid captures, just skip
//         return null;
//       }
//       // Only log errors occasionally to avoid console spam
//       if (Math.random() < 0.1) {
//         console.error('[PoseScreen] Failed to decode camera frame:', error.message || error);
//       }
//       return null;
//     }

//     const imageWidth = rawImageData?.width;
//     const imageHeight = rawImageData?.height;

//     if (!imageWidth || !imageHeight || !rawImageData?.data) {
//       return null;
//     }

//     let imageTensor;
//     try {
//       imageTensor = tf.tidy(() => {
//         const imageTensorWithAlpha = tf.tensor3d(
//           rawImageData.data,
//           [imageHeight, imageWidth, 4],
//           'int32'
//         );
//         return tf.slice(imageTensorWithAlpha, [0, 0, 0], [-1, -1, 3]);
//       });
//     } catch (error) {
//       console.error('[PoseScreen] Failed to create tensor from frame:', error);
//       return null;
//     }

//     try {
//       const estimationConfig = {
//         flipHorizontal: facing === 'front',
//       };

//       const poses = await detectorRef.current.estimatePoses(imageTensor, estimationConfig);
//       if (!poses || poses.length === 0 || !poses[0]?.keypoints) {
//         return null;
//       }

//       // MoveNet keypoint name mapping (MoveNet uses specific names)
//       // Map keypoint names to ensure consistency
//       const keypointNameMap = {
//         'nose': 'nose',
//         'left_eye': 'left_eye',
//         'right_eye': 'right_eye',
//         'left_ear': 'left_ear',
//         'right_ear': 'right_ear',
//         'left_shoulder': 'left_shoulder',
//         'right_shoulder': 'right_shoulder',
//         'left_elbow': 'left_elbow',
//         'right_elbow': 'right_elbow',
//         'left_wrist': 'left_wrist',
//         'right_wrist': 'right_wrist',
//         'left_hip': 'left_hip',
//         'right_hip': 'right_hip',
//         'left_knee': 'left_knee',
//         'right_knee': 'right_knee',
//         'left_ankle': 'left_ankle',
//         'right_ankle': 'right_ankle',
//       };

//       const keypoints = poses[0].keypoints.map((kp, index) => {
//         // MoveNet returns keypoints with 'name' property
//         let name = kp.name;
        
//         // If name doesn't exist, try to map by index (MoveNet has 17 keypoints)
//         if (!name && kp.index !== undefined) {
//           const indexToName = [
//             'nose', 'left_eye', 'right_eye', 'left_ear', 'right_ear',
//             'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow',
//             'left_wrist', 'right_wrist', 'left_hip', 'right_hip',
//             'left_knee', 'right_knee', 'left_ankle', 'right_ankle'
//           ];
//           name = indexToName[kp.index] || `keypoint_${kp.index}`;
//         }
        
//         // Normalize name to lowercase with underscores
//         if (name) {
//           name = name.toLowerCase().replace(/\s+/g, '_');
//         } else {
//           name = `keypoint_${index}`;
//         }
        
//         return {
//           name: keypointNameMap[name] || name,
//           x: kp.x,
//           y: kp.y,
//           score: kp.score ?? 0,
//         };
//       });

//       // Debug: log first few keypoints to verify structure
//       if (keypoints.length > 0) {
//         console.log('[PoseScreen] Sample keypoints:', keypoints.slice(0, 3).map(kp => `${kp.name}: (${kp.x.toFixed(1)}, ${kp.y.toFixed(1)}) score:${kp.score.toFixed(2)}`));
//       }

//       const keypointMap = keypoints.reduce((acc, kp) => {
//         acc[kp.name] = kp;
//         return acc;
//       }, {});

//       const analysis = analyzerRef.current.analyzePose({ keypoints });

//       let phase = null;
//       if (currentExercise === 'jumping-jack') {
//         const leftAnkle = keypointMap.left_ankle;
//         const rightAnkle = keypointMap.right_ankle;
//         const leftShoulder = keypointMap.left_shoulder;
//         const rightShoulder = keypointMap.right_shoulder;

//         if (leftAnkle && rightAnkle && leftShoulder && rightShoulder) {
//           const legSpread = Math.abs(leftAnkle.x - rightAnkle.x);
//           const shoulderWidth = Math.abs(leftShoulder.x - rightShoulder.x) || 100;
//           const armSpread = analysis?.angles?.armSpread || 0;

//           if (legSpread > shoulderWidth * 1.5 && armSpread > 120) {
//             phase = 'spread';
//           } else if (legSpread < shoulderWidth * 0.8) {
//             phase = 'closed';
//           } else {
//             phase = 'middle';
//           }
//         }
//       }

//       return {
//         keypoints,
//         imageWidth,
//         imageHeight,
//         isCorrect: analysis?.isCorrect ?? false,
//         score: analysis?.score ?? 0,
//         angles: analysis?.angles ?? {},
//         phase,
//         repDetected: analysis?.repDetected ?? false,
//       };
//     } catch (error) {
//       console.error('[PoseScreen] Pose estimation error:', error);
//       return null;
//     } finally {
//       if (imageTensor) {
//         imageTensor.dispose();
//       }
//     }
//   }, [currentExercise, facing]);
//     useEffect(() => {
//         // Only request permission once when component mounts
//         if (!permission) {
//           requestPermission();
//         }
//       }, []); // Empty dependency array - only run once on mount

//   useEffect(() => {
//     // Set navigation title
//     if (route.params?.exerciseTitle) {
//       navigation.setOptions({ title: route.params.exerciseTitle });
//     }
    
//     // Reset rep count when exercise changes
//     setRepCount(0);
//     repStateRef.current = {
//       lastPhase: null,
//       lastCorrectState: false,
//       consecutiveCorrectFrames: 0,
//       jumpingJackState: 'waiting_for_closed',
//       phaseStartTime: null,
//       lastStablePhase: null,
//       lastRepTime: Date.now(),
//     };
    
//     // Cleanup on unmount
//     return () => {
//       if (realTimeInterval) {
//         clearInterval(realTimeInterval);
//       }
//     };
//   }, [route.params, navigation]);

//   useEffect(() => {
//     analyzerRef.current = new PoseAnalyzer(currentExercise);
//   }, [currentExercise]);

//   // Try to load ONNX model asset and initialize local PoseRAC session (optional)
//   // useEffect(() => {
//   //   (async () => {
//   //     try {
//   //       // Note: Loading bundled ONNX model in Expo requires special handling.
//   //       // For now, we skip local model loading and rely on WebSocket fallback.
//   //       // To enable local ONNX inference:
//   //       // 1. Build a custom dev client or bare RN app with onnxruntime-react-native native module
//   //       // 2. Use a file path API or a URL to load the model
//   //       console.log('[PoseScreen] Local ONNX model loading is disabled. Using WebSocket fallback.');
//   //       setLocalModelReady(false);
//   //     } catch (err) {
//   //       console.warn('[PoseScreen] Local PoseRAC initialization failed:', err?.message || err);
//   //       setLocalModelReady(false);
//   //     }
//   //   })();
//   // }, []);
//   // useEffect(() => {
//   //   (async () => {
//   //     try {
//   //       // Adjust path if your asset location differs
//   //       const assetModule = require('../assets/poserac.onnx');
//   //       const asset = Asset.Asset ? Asset.Asset.fromModule(assetModule) : Asset.fromModule(assetModule);
//   //       await asset.downloadAsync();
//   //       const modelPath = asset.localUri || asset.uri;
//   //       console.log('[PoseScreen] Initializing local PoseRAC model at', modelPath);
//   //       await initPoseRACSession(modelPath);
//   //       setLocalModelReady(true);
//   //       console.log('[PoseScreen] Local PoseRAC ready');
//   //     } catch (err) {
//   //       console.warn('[PoseScreen] Local PoseRAC not available:', err?.message || err);
//   //       setLocalModelReady(false);
//   //     }
//   //   })();
//   // }, []);

//   useEffect(() => {
//     return () => {
//       if (detectorRef.current?.dispose) {
//         try {
//           detectorRef.current.dispose();
//         } catch (error) {
//           console.warn('[PoseScreen] Error disposing pose detector:', error);
//         }
//         detectorRef.current = null;
//       }
//     };
//   }, []);

//   // Gọi API đánh giá tư thế với hình ảnh chụp từ camera
//   const takeAndEvaluate = async () => {
//     try {
//       if (!cameraRef.current) {
//       Alert.alert('Lỗi', 'Camera không sẵn sàng');
//       return;
//       }
      
//       // ✅ Đảm bảo camera đã ready
//       if (!isCameraReady) {
//         console.warn("Camera chưa sẵn sàng!");
//         Alert.alert('Thông báo', 'Vui lòng đợi camera khởi động');
//         return;
//       }

//       setIsProcessing(true);
//       setDetectionStatus('scanning');
      
//       // ✅ Đợi camera ổn định (tăng thời gian nếu cần)
//       await new Promise(resolve => setTimeout(resolve, 1500));
      
//       // ✅ Thử chụp với cấu hình tốt hơn
//       const photo = await cameraRef.current.takePictureAsync({
//         base64: true,
//         quality: 0.8, // ✅ Tăng quality
//         skipProcessing: true, // ✅ Thử skip processing
//         exif: false,
//         imageType: 'jpg', // ✅ Chỉ định rõ định dạng
//       });
      
//       console.log('📸 Photo captured:', {
//         uri: photo.uri,
//         width: photo.width,
//         height: photo.height,
//         base64Length: photo.base64?.length,
//         firstBytes: photo.base64?.substring(0, 20)
//       });

//       // ✅ Kiểm tra ảnh hợp lệ
//       if (!photo.base64 || photo.base64.length < 1000) {
//         throw new Error('Ảnh chụp không hợp lệ hoặc quá nhỏ');
//       }

//       // ✅ Kiểm tra magic bytes (JPEG phải bắt đầu với /9j/)
//       if (!photo.base64.startsWith('/9j/') && !photo.base64.startsWith('iVBOR')) {
//         console.error('❌ Invalid image format, first 20 chars:', photo.base64.substring(0, 20));
//         throw new Error('Định dạng ảnh không hợp lệ');
//       }

//       setPreviewUri(photo.uri);
      
//       const imageBase64 = `data:image/jpeg;base64,${photo.base64}`;
    
//       const resp = await poseAPI.evaluate({
//         user_id: user?.id,
//         exerciseName: currentExercise,
//         imageBase64
//       });
      
//       // Update detection status based on result
//       if (resp.data && resp.data.success !== false) {
//         if (resp.data.keypoints && resp.data.keypoints.length > 0) {
//           if (resp.data.isCorrect) {
//             setDetectionStatus('correct');
//           } else {
//             setDetectionStatus('incorrect');
//           }
//         } else {
//           setDetectionStatus('detected'); // Has result but no keypoints (shouldn't happen)
//         }
//       } else {
//         setDetectionStatus('no_person');
//       }
      
//       setLastResult(resp.data);
      
//       // Update rep count if in real-time mode
//       if (isRealTimeMode) {
//         updateRepCount(resp.data);
//       }
      
//       // Get original image dimensions for scaling
//       Image.getSize(photo.uri, (width, height) => {
//         setOriginalImageDimensions({ width, height });
//       }, (error) => {
//         console.warn('Failed to get image size:', error);
//         // Set default dimensions if getSize fails
//         setOriginalImageDimensions({ width: 0, height: 0 });
//       });
//     } catch (e) {
//       setDetectionStatus('no_person');
//       const errorMessage = e?.response?.data?.message || e.message || 'Đã xảy ra lỗi';
//       console.log('Pick and evaluate error:', errorMessage);
//       console.log('Error details:', {
//         status: e?.response?.status,
//         data: e?.response?.data,
//         code: e?.code
//       });
//       Alert.alert('Lỗi', errorMessage);
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   // Gọi API đánh giá tư thế với hình ảnh chọn từ thư viện
//   const pickAndEvaluate = async () => {
//     try {
//       setIsProcessing(true);
//       setDetectionStatus('scanning');
//       const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
//       if (perm.status !== 'granted') {
//         Alert.alert('Lỗi', 'Cần quyền truy cập thư viện ảnh');
//         return;
//       }
//       const result = await ImagePicker.launchImageLibraryAsync({
//         mediaTypes: 'images',
//         quality: 0.7,
//         base64: true,
//         allowsEditing: false,
//       });
//       if (result.canceled) {
//         setDetectionStatus('idle');
//         setIsProcessing(false);
//         return;
//       }
//       const asset = result.assets && result.assets[0];
//       if (!asset?.base64) {
//         Alert.alert('Lỗi', 'Không đọc được ảnh đã chọn');
//         setDetectionStatus('idle');
//         return;
//       }
//       setPreviewUri(asset.uri);
//        let base64Data;
//       try {
//         const encodingOption = FileSystem.EncodingType?.Base64 || 'base64';
//         base64Data = await FileSystem.readAsStringAsync(asset.uri, {
//           encoding: encodingOption,
//         });
        
//         console.log('[pickAndEvaluate] Read base64 from file, length:', base64Data.length);
        
//         if (!base64Data || base64Data.length < 100) {
//           throw new Error('Base64 data is too short or empty');
//         }
//       } catch (readError) {
//         console.error('[pickAndEvaluate] Failed to read image as base64:', readError);
//         Alert.alert('Lỗi', 'Không thể đọc ảnh đã chọn');
//         setDetectionStatus('idle');
//         setIsProcessing(false);
//         return;
//       }
      
//       // Determine mime from base64 and convert PNG->JPEG if needed
//       let mimeType = detectMimeFromBase64(base64Data) || asset.mimeType || 'image/jpeg';
//       try {
//         if (mimeType === 'image/png') {
//           const converted = await convertBase64PngToJpeg(base64Data);
//           base64Data = converted;
//           mimeType = 'image/jpeg';
//           console.log('[pickAndEvaluate] Converted PNG->JPEG for upload');
//         }
//       } catch (convErr) {
//         console.warn('[pickAndEvaluate] PNG->JPEG conversion failed:', convErr.message || convErr);
//       }
//       const imageBase64 = `data:${mimeType};base64,${base64Data}`;
//       const resp = await poseAPI.evaluate({
//         user_id: user?.id,
//         exerciseName: currentExercise,
//         imageBase64,
//       });
      
//       // Update detection status based on result
//       if (resp.data && resp.data.success !== false) {
//         if (resp.data.keypoints && resp.data.keypoints.length > 0) {
//           if (resp.data.isCorrect) {
//             setDetectionStatus('correct');
//           } else {
//             setDetectionStatus('incorrect');
//           }
//         } else {
//           setDetectionStatus('detected');
//         }
//       } else {
//         setDetectionStatus('no_person');
//       }
      
//       setLastResult(resp.data);
      
//       // Get original image dimensions for scaling
//       Image.getSize(asset.uri, (width, height) => {
//         setOriginalImageDimensions({ width, height });
//       }, (error) => {
//         console.warn('Failed to get image size:', error);
//         // Set default dimensions if getSize fails
//         setOriginalImageDimensions({ width: 0, height: 0 });
//       });
//     } catch (e) {
//       setDetectionStatus('no_person');
//       const errorMessage = e?.response?.data?.message || e.message || 'Đã xảy ra lỗi';
//       console.log('Pick and evaluate error:', errorMessage);
//       console.log('Error details:', {
//         status: e?.response?.status,
//         data: e?.response?.data,
//         code: e?.code
//       });
//       Alert.alert('Lỗi', errorMessage);
//     } finally {
//       setIsProcessing(false);
//     }
//   };
//   // Gọi API đánh giá tư thế với video chọn từ thư viện và xử lý bằng PoseRAC
//   const pickVideoAndEvaluate = async () => {
//     try {
//       setIsProcessing(true);
//       setDetectionStatus('scanning');
      
//       const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
//       if (perm.status !== 'granted') {
//         Alert.alert('Lỗi', 'Cần quyền truy cập thư viện video');
//         setIsProcessing(false);
//         setDetectionStatus('idle');
//         return;
//       }
      
//       const result = await ImagePicker.launchImageLibraryAsync({
//         mediaTypes: 'videos',
//         allowsEditing: false,
//       });
      
//       if (result.canceled) {
//         setIsProcessing(false);
//         setDetectionStatus('idle');
//         return;
//       }
      
//       const asset = result.assets && result.assets[0];
//       if (!asset) {
//         Alert.alert('Lỗi', 'Không đọc được video đã chọn');
//         setIsProcessing(false);
//         setDetectionStatus('idle');
//         return;
//       }

//       // Map exercise name từ app sang format của PoseRAC
//       const exerciseMap = {
//         'squat': 'squat',
//         'squats': 'squat',
//         'push-up': 'push_up',
//         'push-ups': 'push_up',
//         'pull-up': 'pull_up',
//         'pull-ups': 'pull_up',
//         'front-raise': 'front_raise',
//         'bench-pressing': 'bench_pressing',
//         'jumping-jack': 'jump_jack',
//         'situp': 'situp',
//         'sit-ups': 'situp',
//         'pommelhorse': 'pommelhorse',
//       };
      
//       const poseRACExerciseName = exerciseMap[currentExercise] || 'squat';

//       // Tạo FormData để upload video
//       const formData = new FormData();
//       formData.append('video', {
//         uri: asset.uri,
//         type: asset.mimeType || 'video/mp4',
//         name: asset.fileName || `video_${Date.now()}.mp4`,
//       });
      
//       // Thêm exercise name hint (backend sẽ tự động detect nhưng có thể dùng hint này)
//       // formData.append('exerciseName', poseRACExerciseName);
      
//       // Có thể thêm các tham số tùy chọn
//       // formData.append('enter_threshold', '0.78');
//       // formData.append('exit_threshold', '0.4');

//       // Upload và bắt đầu xử lý video
//       Alert.alert(
//         'Đang xử lý',
//         'Video đang được upload và xử lý. Vui lòng đợi...',
//         [{ text: 'OK' }]
//       );

//       const uploadResponse = await videoAnalysisAPI.processVideo(formData, (progressEvent) => {
//         const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
//         console.log(`Upload progress: ${percentCompleted}%`);
//       });

//       const { analysisId } = uploadResponse.data;
//       console.log('[PoseScreen] Video uploaded, analysis ID:', analysisId);

//       // Poll để check status cho đến khi hoàn thành
//       let analysis = null;
//       let attempts = 0;
//       const maxAttempts = 300; // Tối đa 5 phút (300 * 1 giây)

//       while (attempts < maxAttempts) {
//         await new Promise(resolve => setTimeout(resolve, 10000)); // Đợi 2 giây giữa mỗi lần check
        
//         try {
//           const statusResponse = await videoAnalysisAPI.getAnalysis(analysisId);
//           analysis = statusResponse.data.analysis;
          
//           console.log('[PoseScreen] Analysis status:', analysis.status);
          
//           if (analysis.status === 'completed') {
//             // Hoàn thành! Hiển thị kết quả
//             const repetitions = analysis.repetitionCount || 0;
//             setRepCount(repetitions);
//             setDetectionStatus('correct');
            
//             // Hiển thị video output từ server
//             const videoUrl = await videoAnalysisAPI.getVideoUrl(analysisId);
//             setVideoUri(videoUrl);
//             setIsVideoMode(true);
//             setIsProcessing(false);
//             setLastVideoResult({
//               uri: videoUrl,
//               repCount: repetitions,
//               analysisId,
//               exerciseName: analysis.exerciseName || poseRACExerciseName,
//               completedAt: new Date().toISOString(),
//             });
            
//             Alert.alert(
//               'Hoàn thành!',
//               `Động tác: ${analysis.exerciseName || poseRACExerciseName}\nSố lần lặp lại: ${analysis.repetitionCount || 0}`,
//               [{ text: 'Xem video', onPress: () => {} }]
//             );
//             return;
//           } else if (analysis.status === 'failed') {
//             throw new Error(analysis.errorMessage || 'Xử lý video thất bại');
//           }
//           // Nếu status là 'processing' hoặc 'pending', tiếp tục poll
//         } catch (error) {
//           console.error('[PoseScreen] Error checking analysis status:', error);
//           if (attempts > 10) { // Sau 10 lần thử, báo lỗi
//             throw error;
//           }
//         }
        
//         attempts++;
//       }

//       // Timeout sau 5 phút
//       throw new Error('Xử lý video mất quá nhiều thời gian. Vui lòng thử lại.');
      
//     } catch (e) {
//       const errorMessage = e?.response?.data?.message || e.message || 'Đã xảy ra lỗi khi xử lý video';
//       console.error('[PoseScreen] Video processing error:', errorMessage);
//       Alert.alert('Lỗi', errorMessage);
//       setDetectionStatus('idle');
//       setIsProcessing(false);
//     }
//   };

//   const handleVideoClose = () => {
//     setIsVideoMode(false);
//     setVideoUri(null);
//     setLastResult(null);
//     setDetectionStatus('idle');
//   };

//   const handleVideoRepCountUpdate = (count) => {
//     setRepCount(count);
//     setLastVideoResult((prev) => prev ? { ...prev, repCount: count } : prev);
//   };

//   const handleWatchProcessedVideo = () => {
//     if (!lastVideoResult?.uri) return;
//     setVideoUri(lastVideoResult.uri);
//     setRepCount(lastVideoResult.repCount || 0);
//     setIsVideoMode(true);
//   };
//   // Nhấn icon play để bắt đầu nhận diện tư thế thời gian thực
//   const startRealTimeEvaluation = async () => {
//     if (!cameraRef.current) {
//       Alert.alert('Lỗi', 'Camera chưa sẵn sàng');
//       return;
//     }

//     try {
//       setIsProcessing(true);
//       // 连接 WebSocket 并启动识别会话（后端实时识别）
//       await PoseWebSocket.connect();
//       PoseWebSocket.startSession(currentExercise);
//     } catch (error) {
//       console.error('[PoseScreen] Unable to start real-time (WS):', error);
//       const message = error?.message || 'Không thể kết nối realtime socket. Vui lòng thử lại.';
//       Alert.alert('Lỗi', message);
//       setDetectionStatus('idle');
//       setIsProcessing(false);
//       return;
//     }

//     analyzerRef.current?.reset?.();
//     setIsRealTimeMode(true);
//     isRealTimeModeRef.current = true;
//     setIsProcessing(false);
//     setDetectionStatus('scanning');
//     setCurrentPose(null);
//     isProcessingFrameRef.current = false;
//     lastCaptureTimeRef.current = 0;

//     // Capture and evaluate every ~250ms for real-time detection (backend via socket)
//     const captureFrame = async () => {
//       // Prevent multiple simultaneous captures
//       if (isProcessingFrameRef.current || !cameraRef.current || !isRealTimeModeRef.current) {
//         return;
//       }

//       const now = Date.now();
//       //Ensure minimum 200ms between captures for smooth real-time (reduced from 300ms to allow more frequent updates)
//       if (now - lastCaptureTimeRef.current < 200) {
//         return;
//       }
//       lastCaptureTimeRef.current = now;

//       try {
//         isProcessingFrameRef.current = true;
//         setDetectionStatus('scanning');

//         const photo = await cameraRef.current.takePictureAsync({ 
//           base64: true, 
//           quality: 0.3,
//           imageType: 'jpg',
//           skipProcessing: false // Set to false to ensure JPEG format (PNG conversion is slower)
//         });

//         if (!photo?.base64) {
//           if (isRealTimeModeRef.current) {
//             setDetectionStatus('no_person');
//             setCurrentPose(null); // Clear pose when no photo
//           }
//           return;
//         }

//         // If we have a local ONNX model initialized, run local inference pipeline
//         // if (localModelReady && detectorRef.current) {
//         //   try {
//         //     const localResult = await processPoseFrame(photo);
//         //     if (!localResult) {
//         //       if (isRealTimeModeRef.current) {
//         //         setDetectionStatus('no_person');
//         //         setCurrentPose(null);
//         //       }
//         //       return;
//         //     }

//         //     // Convert keypoints -> Float32Array(99)
//         //     const inputVector = keypointsToInputVector(localResult.keypoints, { width: localResult.imageWidth, height: localResult.imageHeight });

//         //     // Call ONNX runtime
//         //     let probs = null;
//         //     try {
//         //       probs = await runPoseRAC(inputVector);
//         //     } catch (onnxErr) {
//         //       console.warn('[PoseScreen] runPoseRAC error:', onnxErr?.message || onnxErr);
//         //     }

//         //     if (probs && probs.length > 0) {
//         //       // find top class
//         //       let topIndex = 0;
//         //       let topVal = probs[0];
//         //       for (let i = 1; i < probs.length; i++) {
//         //         if (probs[i] > topVal) { topVal = probs[i]; topIndex = i; }
//         //       }
//         //       localResult.modelProbs = probs;
//         //       localResult.modelPred = topIndex;
//         //       localResult.modelTop = topVal;
//         //     }

//         //     // UI state updates
//         //     if (isRealTimeModeRef.current) {
//         //       if (localResult.keypoints?.length) {
//         //         setDetectionStatus(localResult.isCorrect ? 'correct' : 'incorrect');
//         //       } else {
//         //         setDetectionStatus('no_person');
//         //       }
//         //     }

//         //     const poseForOverlay = localResult.keypoints?.length ? {
//         //       keypoints: localResult.keypoints,
//         //       imageWidth: localResult.imageWidth || originalImageDimensions.width || 640,
//         //       imageHeight: localResult.imageHeight || originalImageDimensions.height || 480,
//         //     } : null;
//         //     if (poseForOverlay) {
//         //       setCurrentPose(poseForOverlay);
//         //     } else {
//         //       setCurrentPose(null);
//         //     }

//         //     setLastResult(localResult);

//         //     // Reduce preview update frequency
//         //     const updateTimestamp = Date.now();
//         //     if (updateTimestamp - lastPreviewUpdateRef.current > 800) {
//         //       setPreviewUri(photo.uri);
//         //       Image.getSize(photo.uri, (width, height) => {
//         //         setOriginalImageDimensions({ width, height });
//         //       }, () => {});
//         //       lastPreviewUpdateRef.current = updateTimestamp;
//         //     }

//         //     if (isRealTimeModeRef.current) {
//         //       updateRepCount(localResult);
//         //     }
//         //   } catch (e) {
//         //     console.log('[PoseScreen] Local inference error:', e?.message || e);
//         //     // On error, fallback to WebSocket flow below
//         //   }
//         //   return;
//         // }

//         // Fallback: send frame to backend via WebSocket (existing behavior)
//         // If the server rejects (e.g., "No keypoints detected"), try a local
//         // detection fallback and resend keypoints to the server.
//         let wsResult = null;
//         try {
//           let detectedMime = detectMimeFromBase64(photo.base64);
//           let uploadBase64 = photo.base64;
//           try {
//             if (detectedMime === 'image/png') {
//               const converted = await convertBase64PngToJpeg(photo.base64);
//               uploadBase64 = converted;
//               detectedMime = 'image/jpeg';
//               console.log('[captureFrame] Converted PNG->JPEG for realtime upload');
//             }
//           } catch (convErr) {
//             console.warn('[captureFrame] PNG->JPEG conversion failed:', convErr.message || convErr);
//             // fallback to original photo.base64
//           }

//           const imageBase64 = `data:${detectedMime};base64,${uploadBase64}`;
//           wsResult = await PoseWebSocket.evaluateFrame({
//             user_id: user?.id,
//             exerciseName: currentExercise,
//             imageBase64
//           });
//         } catch (wsError) {
//           // Common case: server returned pose:error (no keypoints) or timed out.
//           console.warn('[PoseScreen] WS evaluateFrame error, will attempt local-detection fallback:', wsError.message || wsError);

//           // Save debug image so we can inspect what was sent (useful for emulator debugging)
//           try {
//             const debugPath = `${FileSystem.documentDirectory}debug_ws_fail_${Date.now()}.jpg`;
//             await FileSystem.copyAsync({ from: photo.uri, to: debugPath });
//             console.log('[PoseScreen] Saved debug image to', debugPath);
//           } catch (saveErr) {
//             console.warn('[PoseScreen] Failed to save debug image:', saveErr.message || saveErr);
//           }

//           // Try local pose detection (if detector is available) and resend keypoints
//           let localResult = null;
//           try {
//             if (detectorRef.current) {
//               localResult = await processPoseFrame(photo);
//             }
//           } catch (localErr) {
//             console.warn('[PoseScreen] Local detection failed during fallback:', localErr.message || localErr);
//             localResult = null;
//           }

//           if (localResult && localResult.keypoints && localResult.keypoints.length) {
//             // Normalize keypoints to a simple format expected by server
//             const keypointsForServer = localResult.keypoints.map(kp => ({
//               x: kp.x,
//               y: kp.y,
//               score: kp.score,
//               name: kp.name
//             }));

//             try {
//               wsResult = await PoseWebSocket.evaluateFrame({
//                 user_id: user?.id,
//                 exerciseName: currentExercise,
//                 keypoints: keypointsForServer
//               });
//               console.log('[PoseScreen] Sent local keypoints as fallback, server responded with frameId:', wsResult?.frameId);
//             } catch (sendErr) {
//               console.warn('[PoseScreen] Sending local keypoints also failed:', sendErr.message || sendErr);
//               wsResult = null;
//             }
//           } else {
//             // No local keypoints available -> cannot recover
//             wsResult = null;
//           }
//         }

//         // wsResult 直接来自后端：{ success, keypoints, isCorrect, score, angles, phase, ... }
//         if (!wsResult || wsResult.success === false) {
//           if (isRealTimeModeRef.current) {
//             setDetectionStatus('no_person');
//             setCurrentPose(null);
//           }
//           return;
//         }

//         // 状态展示
//         if (isRealTimeModeRef.current) {
//           if (wsResult.keypoints?.length) {
//             setDetectionStatus(wsResult.isCorrect ? 'correct' : 'incorrect');
//           } else {
//             setDetectionStatus('no_person');
//           }
//         }

//         const poseForOverlay = wsResult.keypoints?.length ? {
//           keypoints: wsResult.keypoints,
//           imageWidth: originalImageDimensions.width || 640,
//           imageHeight: originalImageDimensions.height || 480,
//         } : null;
//         if (poseForOverlay) {
//           setCurrentPose(poseForOverlay);
//         } else {
//           setCurrentPose(null);
//         }

//         setLastResult(wsResult);

//         // 减少预览更新频率
//         const updateTimestamp = Date.now();
//         if (updateTimestamp - lastPreviewUpdateRef.current > 800) {
//           setPreviewUri(photo.uri);
//           // 记录一次当前帧的尺寸（用于 PoseVisualization 的比例换算）
//           Image.getSize(photo.uri, (width, height) => {
//             setOriginalImageDimensions({ width, height });
//           }, () => {});
//           lastPreviewUpdateRef.current = updateTimestamp;
//         }

//         if (isRealTimeModeRef.current) {
//           updateRepCount(wsResult);
//         }
//       } catch (e) {
//         if (isRealTimeModeRef.current) {
//           setDetectionStatus('no_person');
//           setCurrentPose(null); // Clear pose on error
//         }
//         console.log('Real-time capture error:', e?.message || e);
//       } finally {
//         isProcessingFrameRef.current = false;
//       }
//     };

//     // Start capturing immediately
//     captureFrame();

//     // Then set interval for regular captures (250ms = ~4 FPS for smoother real-time)
//     const interval = setInterval(() => {
//       if (!isRealTimeModeRef.current) {
//         clearInterval(interval);
//         return;
//       }
//       captureFrame();
//     }, 100);

//     setRealTimeInterval(interval);
//   };
//   // Nhấn icon stop để dừng nhận diện tư thế thời gian thực
//   const stopRealTimeEvaluation = () => {
//     setIsRealTimeMode(false);
//     isRealTimeModeRef.current = false;
//     setDetectionStatus('idle');
//     if (realTimeInterval) {
//       clearInterval(realTimeInterval);
//       setRealTimeInterval(null);
//     }
//     setCurrentPose(null);
//     lastPreviewUpdateRef.current = 0;
//     isProcessingFrameRef.current = false;
//     lastCaptureTimeRef.current = 0;
//     // 停止后端会话并断开 socket
//     try {
//       PoseWebSocket.stopSession(currentExercise);
//     } catch {}
//     try {
//       PoseWebSocket.disconnect();
//     } catch {}
//     // Reset rep state when stopping
//     repStateRef.current = {
//       lastPhase: null,
//       lastCorrectState: false,
//       consecutiveCorrectFrames: 0,
//       jumpingJackState: 'waiting_for_closed',
//       phaseStartTime: null,
//       lastStablePhase: null,
//       lastRepTime: Date.now(),
//     };
//     analyzerRef.current?.reset?.();
//   };

//   // Get status information for display
//   const getStatusInfo = () => {
//     switch (detectionStatus) {
//       case 'scanning':
//         return {
//           text: 'Đang quét...',
//           color: '#FFA500',
//           icon: 'scan-circle',
//           bgColor: 'rgba(255, 165, 0, 0.2)'
//         };
//       case 'correct':
//         return {
//           text: '✓ Tư thế đúng',
//           color: '#10B981',
//           icon: 'checkmark-circle',
//           bgColor: 'rgba(16, 185, 129, 0.2)'
//         };
//       case 'incorrect':
//         return {
//           text: '✗ Tư thế sai',
//           color: '#EF4444',
//           icon: 'close-circle',
//           bgColor: 'rgba(239, 68, 68, 0.2)'
//         };
//       case 'no_person':
//         return {
//           text: 'Không phát hiện người',
//           color: '#6B7280',
//           icon: 'person-outline',
//           bgColor: 'rgba(107, 114, 128, 0.2)'
//         };
//       case 'detected':
//         return {
//           text: 'Đã phát hiện',
//           color: '#3B82F6',
//           icon: 'person',
//           bgColor: 'rgba(59, 130, 246, 0.2)'
//         };
//       default:
//         return {
//           text: 'Chưa bắt đầu',
//           color: '#9CA3AF',
//           icon: 'ellipse-outline',
//           bgColor: 'rgba(156, 163, 175, 0.1)'
//         };
//     }
//   };

//   // Function to count reps based on exercise type and pose evaluation
//   const updateRepCount = (result) => {
//     if (!result || !result.angles) return; // Removed isCorrect requirement - we count based on movement, not just perfect form

//     const state = repStateRef.current;
//     const angles = result.angles;
//     let newPhase = null;

//     // Determine current phase based on exercise type
//     switch (currentExercise) {
//       case 'squats':
//       case 'squat': {
//         const avgKnee = angles.avgKnee || (angles.leftKnee + angles.rightKnee) / 2;
//         // Improved logic: down position is when knee angle is small (squatting), up is when standing
//         if (avgKnee < 100) {
//           newPhase = 'down';
//         } else if (avgKnee > 130) {
//           newPhase = 'up';
//         } else {
//           // Keep current phase if in transition zone to avoid false counts
//           newPhase = state.lastPhase || 'middle';
//         }
//         break;
//       }
//       case 'push-ups': {
//         // For push-ups, we can use shoulder position or elbow angle if available
//         // Simplified: assume correct pose when isCorrect is true
//         if (state.consecutiveCorrectFrames < 3) {
//           state.consecutiveCorrectFrames++;
//           return;
//         }
//         // For push-ups, count when transitioning from down to up
//         if (state.lastPhase === 'down' && result.isCorrect) {
//           newPhase = 'up';
//         } else if (!state.lastCorrectState && result.isCorrect) {
//           newPhase = 'down';
//         }
//         break;
//       }
//       case 'plank': {
//         // For plank, count reps based on holding correct position for duration
//         // Count 1 rep every 3-5 seconds of correct pose
//         if (result.isCorrect) {
//           state.consecutiveCorrectFrames++;
//           if (state.consecutiveCorrectFrames >= 15) { // ~3 seconds at 2s interval
//             setRepCount(prev => prev + 1);
//             state.consecutiveCorrectFrames = 0;
//           }
//         } else {
//           state.consecutiveCorrectFrames = 0;
//         }
//         state.lastCorrectState = result.isCorrect;
//         return;
//       }
//       case 'plank-to-downward-dog': {
//         // Count transitions between poses
//         if (state.lastCorrectState !== result.isCorrect) {
//           if (result.isCorrect) {
//             setRepCount(prev => prev + 1);
//           }
//         }
//         state.lastCorrectState = result.isCorrect;
//         return;
//       }
//       case 'jumping-jack': {
//         // For jumping jacks, use state machine to ensure complete cycle: closed -> spread -> closed = 1 rep
//         const currentPhase = result.phase || 'middle';
//         const now = Date.now();
//         const MIN_PHASE_HOLD_MS = 150; // Minimum time a phase must be held to be considered stable (150ms)
//         const REP_COOLDOWN_MS = 600; // Minimum time between rep counts (600ms)
//         const timeSinceLastRep = now - state.lastRepTime;
        
//         // Track stable phase (ignore 'middle' transitions)
//         let stablePhase = currentPhase;
//         if (currentPhase === 'middle') {
//           // If middle, keep last stable phase
//           stablePhase = state.lastStablePhase;
//         } else {
//           // Update last stable phase when we have a non-middle phase
//           state.lastStablePhase = currentPhase;
//         }
        
//         // State machine for jumping jack rep counting
//         // Cycle: waiting_for_closed -> closed -> spread -> closed (count rep) -> waiting_for_closed
//         if (stablePhase && stablePhase !== 'middle') {
//           const phaseChanged = state.lastPhase !== stablePhase;
//           const timeInCurrentPhase = state.phaseStartTime ? now - state.phaseStartTime : 0;
          
//           // Update phase start time when phase changes
//           if (phaseChanged) {
//             state.phaseStartTime = now;
//           }
          
//           // Only process phase transitions if phase has been held for minimum time
//           if (timeInCurrentPhase >= MIN_PHASE_HOLD_MS || !phaseChanged) {
//             switch (state.jumpingJackState) {
//               case 'waiting_for_closed':
//                 // Wait for closed position to start a rep
//                 if (stablePhase === 'closed') {
//                   state.jumpingJackState = 'closed';
//                   state.lastPhase = stablePhase;
//                 }
//                 break;
                
//               case 'closed':
//                 // From closed, wait for spread
//                 if (stablePhase === 'spread') {
//                   state.jumpingJackState = 'spread';
//                   state.lastPhase = stablePhase;
//                 }
//                 // If still closed, stay in closed state
//                 break;
                
//               case 'spread':
//                 // From spread, wait for closed to complete the rep
//                 if (stablePhase === 'closed') {
//                   // Complete cycle: closed -> spread -> closed = 1 rep
//                   if (timeSinceLastRep >= REP_COOLDOWN_MS) {
//                     setRepCount(prev => prev + 1);
//                     state.lastRepTime = now;
//                     state.consecutiveCorrectFrames = 0;
//                   }
//                   // Reset to waiting for next rep
//                   state.jumpingJackState = 'waiting_for_closed';
//                   state.lastPhase = stablePhase;
//                 }
//                 // If still spread, stay in spread state
//                 break;
//             }
//           }
//         }
        
//         // Update lastPhase for tracking
//         if (stablePhase && stablePhase !== 'middle') {
//           state.lastPhase = stablePhase;
//         }
        
//         state.lastCorrectState = result.isCorrect;
//         return;
//       }
//       default:
//         return;
//     }

//     // For squats and push-ups: count when transitioning from down -> up
//     // Add debounce: only count if we've been in 'down' phase for at least 1 frame
//     if (newPhase === 'up' && state.lastPhase === 'down') {
//       // Count rep when we transition from down to up, regardless of isCorrect
//       // This allows counting reps even if form isn't perfect
//       setRepCount(prev => prev + 1);
//       state.consecutiveCorrectFrames = 0;
//     } else if (newPhase === 'down') {
//       // Track consecutive down frames to ensure valid rep
//       state.consecutiveCorrectFrames++;
//     } else if (newPhase !== state.lastPhase) {
//       // Reset counter when phase changes (but not counting)
//       state.consecutiveCorrectFrames = 0;
//     }

//     state.lastPhase = newPhase;
//     state.lastCorrectState = result.isCorrect;
//   };

//   // Show video player if video is selected
//   if (isVideoMode && videoUri) {
//     return (
//       <VideoPlayer
//         videoUri={videoUri}
//         exerciseName={currentExercise}
//         user_id={user?.id}
//         onRepCountUpdate={handleVideoRepCountUpdate}
//         onClose={handleVideoClose}
//       />
//     );
//   }

//   if (!permission || !permission.granted) {
//     return (
//       <View style={styles.center}>
//         <Text style={styles.permissionText}>Cần quyền truy cập camera</Text>
//         <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
//           <Text style={styles.primaryBtnText}>Cho phép</Text>
//         </TouchableOpacity>
//         {!permission?.canAskAgain && (
//           <Text style={{ marginTop: 10, color: '#666', textAlign: 'center' }}>
//             Hãy vào Cài đặt → Ứng dụng → Expo Go → Quyền → Bật Camera
//           </Text>
//         )}
//       </View>
//     );
//   }

//   return (
//     <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
//       <View style={styles.cameraWrap} onLayout={(event) => {
//         const { height } = event.nativeEvent.layout;
//         if (height > 0) {
//           // Store camera wrap height for overlay
//         }
//       }}>
//         <CameraView 
//           ref={cameraRef} 
//           style={styles.camera} 
//           facing={facing} 
//           onCameraReady={() => {
//             console.log('📷 Camera is ready');
//             setIsCameraReady(true);
//             // ✅ Đợi thêm để UI render xong
//             setTimeout(() => {
//               setIsFrameVisible(true);
//               console.log('✅ Camera frame visible');
//             }, 1500); // Tăng từ 1000ms lên 1500ms
//           }}
//         />
        
//         {/* {isRealTimeMode && currentPose?.keypoints?.length > 0 && (
//           <PoseOverlay
//             pose={currentPose}
//             containerWidth={Dimensions.get('window').width}
//             containerHeight={300}
//             flipHorizontal={facing === 'front'}
//           />
//         )} */}
//         <View style={styles.switchRow}>
//           <TouchableOpacity style={styles.switchBtn} onPress={() => setFacing((p) => (p === 'back' ? 'front' : 'back'))}>
//             <Icon name="camera-reverse" size={18} color={colors.iconDefault} />
//             <Text style={styles.switchText}>Đổi camera</Text>
//           </TouchableOpacity>
//         </View>
        
//         {/* Detection Status Overlay */}
//         {(isRealTimeMode || detectionStatus !== 'idle') && (
//           <View style={[
//             styles.statusOverlay, 
//             { 
//               backgroundColor: getStatusInfo().bgColor,
//               borderColor: getStatusInfo().color
//             }
//           ]}>
//             <Icon 
//               name={getStatusInfo().icon} 
//               size={24} 
//               color={getStatusInfo().color} 
//               style={detectionStatus === 'scanning' ? styles.statusIconPulse : null}
//             />
//             <Text style={[styles.statusText, { color: getStatusInfo().color }]}>
//               {getStatusInfo().text}
//             </Text>
//             {lastResult && lastResult.score !== undefined && detectionStatus !== 'scanning' && (
//               <Text style={[styles.statusScore, { color: getStatusInfo().color }]}>
//                 Điểm: {Math.round((lastResult.score || 0) * 100)}/100
//               </Text>
//             )}
//           </View>
//         )}
//       </View>

//       <View style={styles.actions}>
//         {!isRealTimeMode ? (
//           <>
//             <TouchableOpacity style={[styles.captureBtn, { marginTop: 0 }]} onPress={takeAndEvaluate} disabled={isProcessing}>
//               {isProcessing ? (
//                 <ActivityIndicator color="#fff" />
//               ) : (
//                 <>
//                   <Icon name="camera" size={22} color={colors.textOnPrimary} />
//                   <Text style={styles.captureText}>Chụp ảnh đánh giá</Text>
//                 </>
//               )}
//             </TouchableOpacity>
            
//             <TouchableOpacity 
//               style={[styles.captureBtn, styles.realTimeBtn, { marginTop: 10 }]} 
//               onPress={startRealTimeEvaluation} 
//               disabled={isProcessing || !permission?.granted}
//             >
//               <Icon name="videocam" size={22} color={colors.textOnPrimary} />
//               <Text style={styles.captureText}>Camera thời gian thực</Text>
//             </TouchableOpacity>

//             <TouchableOpacity 
//               style={[styles.captureBtn, { marginTop: 10, backgroundColor: colors.iconSuccess }]} 
//               onPress={pickAndEvaluate} 
//               disabled={isProcessing}
//             >
//               {isProcessing ? (
//                 <ActivityIndicator color={colors.textOnPrimary} />
//               ) : (
//                 <>
//                   <Icon name="images" size={22} color={colors.textOnPrimary} />
//                   <Text style={styles.captureText}>Chọn ảnh từ thư viện</Text>
//                 </>
//               )}
//             </TouchableOpacity>

//             <TouchableOpacity 
//               style={[styles.captureBtn, { marginTop: 10, backgroundColor: colors.textSecondary }]} 
//               onPress={pickVideoAndEvaluate} 
//               disabled={isProcessing}
//             >
//               {isProcessing ? (
//                 <ActivityIndicator color={colors.textWhite} />
//               ) : (
//                 <>
//                   <Icon name="film" size={22} color={colors.textWhite} />
//                   <Text style={[styles.captureText, { color: colors.textWhite }]}>Tải video lên đánh giá</Text>
//                 </>
//               )}
//             </TouchableOpacity>
//           </>
//         ) : (
//           <TouchableOpacity 
//             style={[styles.captureBtn, styles.stopBtn]} 
//             onPress={stopRealTimeEvaluation}
//           >
//             <Icon name="stop-circle" size={22} color={colors.textWhite} />
//             <Text style={[styles.captureText, { color: colors.textWhite }]}>Dừng nhận diện thời gian thực</Text>
//           </TouchableOpacity>
//         )}
//       </View>

//       {isRealTimeMode && (
//         <View style={styles.realTimeIndicator}>
//           <View style={styles.pulseDot} />
//           <Text style={styles.realTimeText}>Đang nhận diện tư thế thời gian thực...</Text>
//         </View>
//       )}

//       {/* Rep Counter - Only show in real-time mode or when rep count > 0 */}
//       {(isRealTimeMode || repCount > 0) && (
//         <View style={styles.repCounterContainer}>
//           <View style={styles.repCounterCircle}>
//             <Text style={styles.repCounterNumber}>{repCount}</Text>
//           </View>
//           <Text style={styles.repCounterLabel}>Số lần tập</Text>
//         </View>
//       )}

//       {lastVideoResult?.uri && !isVideoMode && (
//         <View style={styles.videoSummaryBox}>
//           <View style={styles.videoSummaryHeader}>
//             <Icon name="film" size={22} color={colors.primary} />
//             <Text style={styles.videoSummaryTitle}>Video đã xử lý</Text>
//           </View>
//           <Text style={styles.videoSummaryLine}>
//             Động tác: {lastVideoResult.exerciseName || exerciseTitle}
//           </Text>
//           <Text style={styles.videoSummaryLine}>
//             Số lần lặp lại: {lastVideoResult.repCount || 0}
//           </Text>
//           <TouchableOpacity 
//             style={[styles.captureBtn, styles.watchAgainBtn]} 
//             onPress={handleWatchProcessedVideo}
//           >
//             <Icon name="play-circle" size={22} color={colors.textOnPrimary} />
//             <Text style={styles.captureText}>Xem lại video</Text>
//           </TouchableOpacity>
//         </View>
//       )}

//       {previewUri && (
//         <View style={styles.resultWrap}>
//           <TouchableOpacity 
//             style={styles.imageContainer}
//             activeOpacity={0.9}
//             onPress={() => setIsZoomed(true)}
//           >
//             <Image 
//               source={{ uri: previewUri }} 
//               style={styles.preview}
//               onLayout={(e) => {
//                 const { width, height } = e.nativeEvent.layout;
//                 if (width > 0 && height > 0) {
//                   setImageDimensions({ width, height });
//                 }
//               }}
//               resizeMode="contain"
//             />
//             {lastResult && lastResult.keypoints && imageDimensions.width > 0 && originalImageDimensions && originalImageDimensions.width > 0 && (
//               <PoseVisualization
//                 imageWidth={imageDimensions.width}
//                 imageHeight={imageDimensions.height}
//                 originalWidth={originalImageDimensions.width}
//                 originalHeight={originalImageDimensions.height}
//                 detectedKeypoints={lastResult.keypoints}
//                 exerciseName={currentExercise}
//                 showStandard={true}
//                 showDetected={true}
//               />
//             )}
//             <View style={styles.zoomHint}>
//               <Icon name="resize-outline" size={20} color="#fff" />
//             </View>
//           </TouchableOpacity>
          
//           {/* Zoom Modal */}
//           <Modal
//             visible={isZoomed}
//             transparent={true}
//             animationType="fade"
//             onRequestClose={() => setIsZoomed(false)}
//           >
//             <View style={styles.zoomContainer}>
//               <TouchableOpacity 
//                 style={styles.zoomCloseBtn}
//                 onPress={() => setIsZoomed(false)}
//               >
//                 <Icon name="close-circle" size={32} color="#fff" />
//               </TouchableOpacity>
//               <View style={styles.zoomImageWrapper}>
//                 <Image 
//                   source={{ uri: previewUri }} 
//                   style={styles.zoomImage}
//                   onLayout={(e) => {
//                     const { width, height } = e.nativeEvent.layout;
//                     if (width > 0 && height > 0) {
//                       setZoomImageDimensions({ width, height });
//                     }
//                   }}
//                   resizeMode="contain"
//                 />
//                 {lastResult && lastResult.keypoints && zoomImageDimensions.width > 0 && originalImageDimensions && originalImageDimensions.width > 0 && (
//                   <View style={styles.zoomVisualizationContainer}>
//                     <PoseVisualization
//                       imageWidth={zoomImageDimensions.width}
//                       imageHeight={zoomImageDimensions.height}
//                       originalWidth={originalImageDimensions.width}
//                       originalHeight={originalImageDimensions.height}
//                       detectedKeypoints={lastResult.keypoints}
//                       exerciseName={currentExercise}
//                       showStandard={true}
//                       showDetected={true}
//                     />
//                   </View>
//                 )}
//               </View>
//             </View>
//           </Modal>
//           {lastResult && (
//             <View style={styles.resultBox}>
//               <Text style={styles.resultTitle}>Kết quả</Text>
//               <Text style={styles.resultLine}>Đúng tư thế: {lastResult.isCorrect ? 'Có' : 'Không'}</Text>
//               <Text style={styles.resultLine}>Điểm: {Math.round((lastResult.score || 0) * 100)} / 100</Text>
//               {lastResult.angles && (
//                 <View style={styles.anglesContainer}>
//                   <Text style={styles.anglesTitle}>Góc đo:</Text>
//                   {Object.entries(lastResult.angles).map(([key, value]) => (
//                     <Text key={key} style={styles.resultLine}>
//                       {key}: {Math.round(value)}°
//                     </Text>
//                   ))}
//                 </View>
//               )}
//             </View>
//           )}
//           {lastResult && lastResult.keypoints && (
//             <View style={styles.legendBox}>
//               <Text style={styles.legendTitle}>Chú thích:</Text>
//               <View style={styles.legendItem}>
//                 <View style={[styles.legendDot, { backgroundColor: COLORS.detected.correct }]} />
//                 <Text style={styles.legendText}>Keypoint đúng (xanh)</Text>
//               </View>
//               <View style={styles.legendItem}>
//                 <View style={[styles.legendDot, { backgroundColor: COLORS.detected.incorrect }]} />
//                 <Text style={styles.legendText}>Keypoint sai (đỏ)</Text>
//               </View>
//               <View style={styles.legendItem}>
//                 <View style={[styles.legendDot, { backgroundColor: COLORS.standard.point }]} />
//                 <Text style={styles.legendText}>Vị trí chuẩn (xanh dương)</Text>
//               </View>
//             </View>
//           )}
//         </View>
//       )}
//     </ScrollView >
//   );
// };

// const COLORS = {
//   detected: {
//     correct: '#51CF66',
//     incorrect: '#FF6B6B',
//   },
//   standard: {
//     point: '#4ECDC4',
//   },
// };

// const styles = StyleSheet.create({
//   container: { flex: 1, backgroundColor: colors.background },
//   cameraWrap: { height: 360, backgroundColor: colors.black, position: 'relative' },
//   camera: { flex: 1 },
//   switchRow: { position: 'absolute', right: 12, bottom: 12, zIndex: 10 },
//   statusOverlay: {
//     position: 'absolute',
//     top: 12,
//     left: 12,
//     right: 12,
//     flexDirection: 'row',
//     alignItems: 'center',
//     paddingVertical: 10,
//     paddingHorizontal: 14,
//     borderRadius: 12,
//     borderWidth: 2,
//     zIndex: 10,
//   },
//   statusText: {
//     fontSize: 14,
//     fontWeight: '700',
//     marginLeft: 8,
//     flex: 1,
//   },
//   statusScore: {
//     fontSize: 12,
//     fontWeight: '600',
//     marginLeft: 8,
//     opacity: 0.9,
//   },
//   statusIconPulse: {
//     opacity: 0.8,
//   },
//   switchBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: colors.border },
//   switchText: { color: colors.text, fontWeight: '600', marginLeft: 6 },
//   actions: { padding: 16, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
//   captureBtn: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, paddingVertical: 14, borderRadius: 12, shadowColor: colors.black, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },
//   realTimeBtn: { backgroundColor: colors.iconWarning },
//   stopBtn: { backgroundColor: colors.iconDanger },
//   captureText: { color: colors.textOnPrimary, fontSize: 15, fontWeight: '600', marginLeft: 8 },
//   watchAgainBtn: { marginTop: 16 },
//   realTimeIndicator: {
//     flexDirection: 'row',
//     alignItems: 'center',
//     justifyContent: 'center',
//     backgroundColor: colors.card,
//     paddingVertical: 10,
//     paddingHorizontal: 14,
//     marginHorizontal: 16,
//     marginTop: 10,
//     borderRadius: 10,
//     borderWidth: 1,
//     borderColor: colors.iconWarning,
//   },
//   pulseDot: {
//     width: 10,
//     height: 10,
//     borderRadius: 5,
//     backgroundColor: colors.iconWarning,
//     marginRight: 8,
//   },
//   realTimeText: {
//     color: colors.text,
//     fontSize: 14,
//     fontWeight: '600',
//   },
//   repCounterContainer: {
//     alignItems: 'center',
//     justifyContent: 'center',
//     paddingVertical: 20,
//     paddingHorizontal: 16,
//     backgroundColor: colors.card,
//     borderTopWidth: 1,
//     borderTopColor: colors.border,
//   },
//   repCounterCircle: {
//     width: 100,
//     height: 100,
//     borderRadius: 50,
//     backgroundColor: colors.primary,
//     justifyContent: 'center',
//     alignItems: 'center',
//     shadowColor: colors.black,
//     shadowOffset: {
//       width: 0,
//       height: 2,
//     },
//     shadowOpacity: 0.15,
//     shadowRadius: 4,
//     elevation: 4,
//     marginBottom: 8,
//   },
//   repCounterNumber: {
//     fontSize: 42,
//     fontWeight: 'bold',
//     color: colors.textOnPrimary,
//   },
//   repCounterLabel: {
//     fontSize: 16,
//     color: colors.textSecondary,
//     fontWeight: '600',
//   },
//   resultWrap: { padding: 16 },
//   imageContainer: { position: 'relative', marginBottom: 12 },
//   preview: { width: '100%', height: 220, borderRadius: 16 },
//   zoomHint: {
//     position: 'absolute',
//     bottom: 10,
//     right: 10,
//     backgroundColor: 'rgba(0, 0, 0, 0.6)',
//     borderRadius: 20,
//     padding: 8,
//     width: 36,
//     height: 36,
//     justifyContent: 'center',
//     alignItems: 'center'
//   },
//   resultBox: { backgroundColor: colors.card, borderRadius: 16, padding: 16, shadowColor: colors.black, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3, marginBottom: 12 },
//   resultTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8, color: colors.text },
//   resultLine: { fontSize: 14, color: colors.text, marginBottom: 4 },
//   anglesContainer: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
//   anglesTitle: { fontSize: 14, fontWeight: '600', color: colors.textSecondary, marginBottom: 4 },
//   legendBox: { backgroundColor: colors.card, borderRadius: 16, padding: 16, shadowColor: colors.black, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },
//   legendTitle: { fontSize: 14, fontWeight: '700', marginBottom: 8, color: colors.text },
//   legendItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
//   legendDot: { width: 16, height: 16, borderRadius: 8, marginRight: 8 },
//   legendText: { fontSize: 13, color: colors.textSecondary },
//   videoSummaryBox: { backgroundColor: colors.card, marginHorizontal: 16, marginTop: 16, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, shadowColor: colors.black, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },
//   videoSummaryHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
//   videoSummaryTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
//   videoSummaryLine: { fontSize: 14, color: colors.textSecondary, marginBottom: 4 },
//   center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
//   permissionText: { fontSize: 16, color: colors.text, marginBottom: 12 },
//   primaryBtn: { backgroundColor: colors.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 16, shadowColor: colors.black, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 3 },
//   primaryBtnText: { color: colors.textWhite, fontWeight: '700' },
//   zoomContainer: { 
//     flex: 1, 
//     backgroundColor: 'rgba(0, 0, 0, 0.95)', 
//     justifyContent: 'center', 
//     alignItems: 'center' 
//   },
//   zoomCloseBtn: { 
//     position: 'absolute', 
//     top: 50, 
//     right: 20, 
//     zIndex: 1000, 
//     backgroundColor: 'rgba(0, 0, 0, 0.5)', 
//     borderRadius: 20, 
//     padding: 10,
//     width: 40,
//     height: 40,
//     justifyContent: 'center',
//     alignItems: 'center'
//   },
//   zoomImageWrapper: { 
//     width: Dimensions.get('window').width, 
//     height: Dimensions.get('window').height,
//     justifyContent: 'center',
//     alignItems: 'center',
//     position: 'relative'
//   },
//   zoomImage: { 
//     width: Dimensions.get('window').width, 
//     height: Dimensions.get('window').height 
//   },
//   zoomVisualizationContainer: {
//     position: 'absolute',
//     top: 0,
//     left: 0,
//     width: Dimensions.get('window').width,
//     height: Dimensions.get('window').height,
//     justifyContent: 'center',
//     alignItems: 'center'
//   }
// });

// export default PoseScreen;


