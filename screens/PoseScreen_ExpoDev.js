/**
 * PoseScreen_ExpoDev.js - Phiên bản Expo Dev Client
 * 
 * Thay thế PoseScreen.js khi dùng Expo Dev Client
 * Sử dụng react-native-vision-camera cho real-time frame processing
 * 
 * ⚠️ YÊU CẦU: Expo Dev Client (không hoạt động với Expo Go)
 */

// Polyfill for Buffer
import { Buffer } from 'buffer';
global.Buffer = Buffer;

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  Dimensions,
  PermissionsAndroid,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { Camera, useCameraDevice, useFrameProcessor } from 'react-native-vision-camera';
import { runOnJS } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator } from 'expo-image-manipulator';
import Icon from 'react-native-vector-icons/Ionicons';
import { useAuth } from '../context/AuthContext';
import { poseAPI, videoAnalysisAPI } from '../services/api';
import PoseWebSocket from '../services/poseWebSocket';
import PoseAnalyzer from '../components/PoseDetector';
import VideoPlayer from '../components/VideoPlayer';
import PoseVisualization from '../components/PoseVisualization';
import colors from '../theme/colors';
import FrameProcessor from '../services/FrameProcessor';

// Buffer polyfill
if (typeof global.Buffer === 'undefined') {
  global.Buffer = Buffer;
}

// Constants
const FRAME_INTERVAL = 100; // ms (10 FPS)

const PoseScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const cameraRef = useRef(null);
  const [hasPermission, setHasPermission] = useState(null);

  const requestPermission = useCallback(async () => {
    try {
      // Try vision-camera request first (works for dev-client / native builds)
      let status = null;
      try {
        status = await Camera.requestCameraPermission();
      } catch (err) {
        console.debug('[PoseScreen] Camera.requestCameraPermission error', err?.message || err);
        status = null;
      }

      // Normalize and accept multiple possible success values
      if (status === 'authorized' || status === 'granted') {
        setHasPermission(true);
        return;
      }

      // Fallback: use PermissionsAndroid for Android runtime dialog (works in Expo run:android)
      try {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
          title: 'Quyền truy cập camera',
          message: 'Ứng dụng cần quyền truy cập camera để nhận diện tư thế',
          buttonNeutral: 'Hỏi sau',
          buttonNegative: 'Hủy',
          buttonPositive: 'Cho phép',
        });

        if (granted === PermissionsAndroid.RESULTS.GRANTED) {
          setHasPermission(true);
          return;
        }
      } catch (permErr) {
        console.warn('[PoseScreen] PermissionsAndroid.request failed', permErr?.message || permErr);
      }

      // Not granted
      setHasPermission(false);
    } catch (e) {
      console.warn('[PoseScreen] Camera permission request failed:', e?.message || e);
      setHasPermission(false);
    }
  }, []);
  
  // State
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  const [previewUri, setPreviewUri] = useState(null);
  const [facing, setFacing] = useState('back');
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
  const [originalImageDimensions, setOriginalImageDimensions] = useState({ width: 0, height: 0 });
  const [currentExercise, setCurrentExercise] = useState(route.params?.exerciseName || 'squat');
  const [exerciseTitle, setExerciseTitle] = useState(route.params?.exerciseTitle || 'Squat');
  const [isRealTimeMode, setIsRealTimeMode] = useState(false);
  const [repCount, setRepCount] = useState(0);
  const [videoUri, setVideoUri] = useState(null);
  const [isVideoMode, setIsVideoMode] = useState(false);
  const [lastVideoResult, setLastVideoResult] = useState(null);
  const [currentPose, setCurrentPose] = useState(null);
  const [detectionStatus, setDetectionStatus] = useState('idle');
  const [cameraActive, setCameraActive] = useState(true);
  
  // Refs
  const isRealTimeModeRef = useRef(false);
  const lastFrameTimeRef = useRef(0);
  const analyzerRef = useRef(new PoseAnalyzer(currentExercise));
  const repStateRef = useRef({
    lastPhase: null,
    lastCorrectState: false,
    consecutiveCorrectFrames: 0,
    jumpingJackState: 'waiting_for_closed',
    phaseStartTime: null,
    lastStablePhase: null,
    lastRepTime: Date.now(),
  });
  
  const { user } = useAuth();
  const cameraDevice = useCameraDevice(facing);

  // ============================================
  // REQUEST PERMISSIONS
  // ============================================
  useEffect(() => {
    // If we don't know permission yet, request it on mount
    if (hasPermission !== true) {
      requestPermission();
    }
  }, [hasPermission, requestPermission]);

  useEffect(() => {
    if (route.params?.exerciseTitle) {
      navigation.setOptions({ title: route.params.exerciseTitle });
    }
    setRepCount(0);
    repStateRef.current = {
      lastPhase: null,
      lastCorrectState: false,
      consecutiveCorrectFrames: 0,
      jumpingJackState: 'waiting_for_closed',
      phaseStartTime: null,
      lastStablePhase: null,
      lastRepTime: Date.now(),
    };
  }, [route.params, navigation]);

  useEffect(() => {
    analyzerRef.current = new PoseAnalyzer(currentExercise);
  }, [currentExercise]);

  // ============================================
  // CAMERA FRAME PROCESSOR
  // ============================================
  
  const handleCameraFrame = useCallback(
    async (frame) => {
      try {
        if (!isRealTimeModeRef.current) {
          return;
        }

        const now = Date.now();
        if (now - lastFrameTimeRef.current < FRAME_INTERVAL) {
          return;
        }

        lastFrameTimeRef.current = now;

        // 1. Process frame để lấy base64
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

        // 2. Tạo data URL
        const imageBase64 = `data:image/jpeg;base64,${base64}`;

        // 3. Gửi cho backend via WebSocket
        let wsResult = null;
        try {
          wsResult = await PoseWebSocket.evaluateFrame({
            user_id: user?.id,
            exerciseName: currentExercise,
            imageBase64,
          });
        } catch (wsError) {
          console.warn('[PoseScreen] WebSocket error:', wsError.message);
          if (isRealTimeModeRef.current) {
            setDetectionStatus('no_person');
          }
          return;
        }

        // 4. Cập nhật UI
        if (!wsResult || wsResult.success === false) {
          if (isRealTimeModeRef.current) {
            setDetectionStatus('no_person');
          }
          return;
        }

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
      } catch (error) {
        console.error('[PoseScreen] Camera frame handler error:', error);
      }
    },
    [currentExercise, user?.id]
  );

  const frameProcessor = useFrameProcessor((frame) => {
    'worklet';
    
    if (!cameraActive || !isRealTimeModeRef.current) {
      return;
    }

    runOnJS(handleCameraFrame)(frame);
  }, [cameraActive, handleCameraFrame]);

  // ============================================
  // TAKE AND EVALUATE (SINGLE PHOTO)
  // ============================================

  const takeAndEvaluate = async () => {
    try {
      if (!cameraRef.current) {
        Alert.alert('Lỗi', 'Camera không sẵn sàng');
        return;
      }

      setIsProcessing(true);
      setDetectionStatus('scanning');

      // Chụp ảnh
      const photo = await cameraRef.current.takeSnapshot({ quality: 0.8 });

      if (!photo) {
        throw new Error('Không thể chụp ảnh');
      }

      // photo may contain either { uri } or { base64 } depending on platform/API
      const photoUri = photo.uri ?? photo.path ?? photo.filePath ?? null;
      const photoBase64 = photo.base64 ?? null;

      if (photoBase64) {
        setPreviewUri(`data:image/jpeg;base64,${photoBase64}`);
      } else if (photoUri) {
        setPreviewUri(photoUri);
      } else {
        throw new Error('Ảnh chụp không trả về uri hoặc base64');
      }

      // Đọc base64: if we already have base64 use it, otherwise read file
      let base64Data = photoBase64;
      if (!base64Data) {
        const encodingOption = FileSystem.EncodingType?.Base64 || 'base64';
        if (!photoUri) throw new Error('Không có đường dẫn ảnh để đọc');

        // Normalize URI: expo-file-system expects a file:// or content:// scheme on Android
        let readUri = photoUri;
        if (readUri.startsWith('/')) readUri = `file://${readUri}`;

        try {
          const info = await FileSystem.getInfoAsync(readUri, { size: false });
          if (!info.exists) {
            console.warn('[PoseScreen] readAsStringAsync: file does not exist', readUri, info);
          }
        } catch (infoErr) {
          console.debug('[PoseScreen] getInfoAsync failed for', readUri, infoErr?.message || infoErr);
        }

        try {
          base64Data = await FileSystem.readAsStringAsync(readUri, { encoding: encodingOption });
        } catch (fsErr) {
          console.error('[PoseScreen] readAsStringAsync failed for', readUri, fsErr);
          throw new Error('Không thể đọc ảnh từ đường dẫn');
        }
      }

      const imageBase64 = `data:image/jpeg;base64,${base64Data}`;

      // Gửi API
      const resp = await poseAPI.evaluate({
        user_id: user?.id,
        exerciseName: currentExercise,
        imageBase64,
      });

      if (resp.data && resp.data.success !== false) {
        if (resp.data.keypoints && resp.data.keypoints.length > 0) {
          if (resp.data.isCorrect) {
            setDetectionStatus('correct');
          } else {
            setDetectionStatus('incorrect');
          }
        } else {
          setDetectionStatus('detected');
        }
      } else {
        setDetectionStatus('no_person');
      }

      setLastResult(resp.data);

      Image.getSize(
        photo.uri,
        (width, height) => {
          setOriginalImageDimensions({ width, height });
        },
        (error) => {
          console.warn('Failed to get image size:', error);
          setOriginalImageDimensions({ width: 0, height: 0 });
        }
      );
    } catch (e) {
      setDetectionStatus('no_person');
      const errorMessage = e?.response?.data?.message || e.message || 'Đã xảy ra lỗi';
      console.error('[PoseScreen] takeAndEvaluate error:', errorMessage);
      Alert.alert('Lỗi', errorMessage);
    } finally {
      setIsProcessing(false);
    }
  };

  // ============================================
  // PICK AND EVALUATE (FROM LIBRARY)
  // ============================================

  const pickAndEvaluate = async () => {
    try {
      setIsProcessing(true);
      setDetectionStatus('scanning');

      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Lỗi', 'Cần quyền truy cập thư viện ảnh');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        quality: 0.7,
        base64: false,
        allowsEditing: false,
      });

      if (result.canceled) {
        setDetectionStatus('idle');
        setIsProcessing(false);
        return;
      }

      const asset = result.assets?.[0];
      if (!asset) {
        Alert.alert('Lỗi', 'Không đọc được ảnh đã chọn');
        setDetectionStatus('idle');
        return;
      }

      const assetUri = asset.uri ?? asset.path ?? null;
      const assetBase64 = asset.base64 ?? null;

      if (assetBase64) {
        setPreviewUri(`data:image/jpeg;base64,${assetBase64}`);
      } else if (assetUri) {
        setPreviewUri(assetUri);
      }

      // Đọc base64
      let base64Data = assetBase64;
      if (!base64Data) {
        const encodingOption = FileSystem.EncodingType?.Base64 || 'base64';
        if (!assetUri) {
          Alert.alert('Lỗi', 'Không có đường dẫn ảnh để đọc');
          setDetectionStatus('idle');
          setIsProcessing(false);
          return;
        }

        let readUri = assetUri;
        if (readUri.startsWith('/')) readUri = `file://${readUri}`;

        try {
          const info = await FileSystem.getInfoAsync(readUri, { size: false });
          if (!info.exists) {
            console.warn('[PoseScreen] readAsStringAsync: file does not exist', readUri, info);
          }
        } catch (infoErr) {
          console.debug('[PoseScreen] getInfoAsync failed for', readUri, infoErr?.message || infoErr);
        }

        try {
          base64Data = await FileSystem.readAsStringAsync(readUri, { encoding: encodingOption });
        } catch (fsErr) {
          console.error('[PoseScreen] readAsStringAsync failed for', readUri, fsErr);
          Alert.alert('Lỗi', 'Không thể đọc ảnh từ đường dẫn');
          setDetectionStatus('idle');
          setIsProcessing(false);
          return;
        }
      }

      const imageBase64 = `data:image/jpeg;base64,${base64Data}`;

      // Gửi API
      const resp = await poseAPI.evaluate({
        user_id: user?.id,
        exerciseName: currentExercise,
        imageBase64,
      });

      if (resp.data && resp.data.success !== false) {
        if (resp.data.keypoints && resp.data.keypoints.length > 0) {
          if (resp.data.isCorrect) {
            setDetectionStatus('correct');
          } else {
            setDetectionStatus('incorrect');
          }
        } else {
          setDetectionStatus('detected');
        }
      } else {
        setDetectionStatus('no_person');
      }

      setLastResult(resp.data);

      Image.getSize(
        asset.uri,
        (width, height) => {
          setOriginalImageDimensions({ width, height });
        },
        (error) => {
          console.warn('Failed to get image size:', error);
          setOriginalImageDimensions({ width: 0, height: 0 });
        }
      );
    } catch (e) {
      setDetectionStatus('no_person');
      const errorMessage = e?.response?.data?.message || e.message || 'Đã xảy ra lỗi';
      console.error('[PoseScreen] pickAndEvaluate error:', errorMessage);
      Alert.alert('Lỗi', errorMessage);
    } finally {
      setIsProcessing(false);
    }
  };

  // ============================================
  // PICK VIDEO AND EVALUATE
  // ============================================

  const pickVideoAndEvaluate = async () => {
    try {
      setIsProcessing(true);
      setDetectionStatus('scanning');

      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Lỗi', 'Cần quyền truy cập thư viện video');
        setIsProcessing(false);
        setDetectionStatus('idle');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'videos',
        allowsEditing: false,
      });

      if (result.canceled) {
        setIsProcessing(false);
        setDetectionStatus('idle');
        return;
      }

      const asset = result.assets?.[0];
      if (!asset) {
        Alert.alert('Lỗi', 'Không đọc được video đã chọn');
        setIsProcessing(false);
        setDetectionStatus('idle');
        return;
      }

      const exerciseMap = {
        squat: 'squat',
        squats: 'squat',
        'push-up': 'push_up',
        'push-ups': 'push_up',
        'pull-up': 'pull_up',
        'pull-ups': 'pull_up',
        'front-raise': 'front_raise',
        'bench-pressing': 'bench_pressing',
        'jumping-jack': 'jump_jack',
        situp: 'situp',
        'sit-ups': 'situp',
        pommelhorse: 'pommelhorse',
      };

      const poseRACExerciseName = exerciseMap[currentExercise] || 'squat';

      const formData = new FormData();
      formData.append('video', {
        uri: asset.uri,
        type: asset.mimeType || 'video/mp4',
        name: asset.fileName || `video_${Date.now()}.mp4`,
      });

      Alert.alert(
        'Đang xử lý',
        'Video đang được upload và xử lý. Vui lòng đợi...',
        [{ text: 'OK' }]
      );

      const uploadResponse = await videoAnalysisAPI.processVideo(formData);
      const { analysisId } = uploadResponse.data;

      let analysis = null;
      let attempts = 0;
      const maxAttempts = 300;

      while (attempts < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 10000));

        try {
          const statusResponse = await videoAnalysisAPI.getAnalysis(analysisId);
          analysis = statusResponse.data.analysis;

          if (analysis.status === 'completed') {
            const repetitions = analysis.repetitionCount || 0;
            setRepCount(repetitions);
            setDetectionStatus('correct');

            const videoUrl = await videoAnalysisAPI.getVideoUrl(analysisId);
            setVideoUri(videoUrl);
            setIsVideoMode(true);
            setIsProcessing(false);
            setLastVideoResult({
              uri: videoUrl,
              repCount: repetitions,
              analysisId,
              exerciseName: analysis.exerciseName || poseRACExerciseName,
              completedAt: new Date().toISOString(),
            });

            Alert.alert(
              'Hoàn thành!',
              `Động tác: ${analysis.exerciseName || poseRACExerciseName}\nSố lần lặp lại: ${analysis.repetitionCount || 0}`,
              [{ text: 'Xem video', onPress: () => {} }]
            );
            return;
          } else if (analysis.status === 'failed') {
            throw new Error(analysis.errorMessage || 'Xử lý video thất bại');
          }
        } catch (error) {
          console.error('[PoseScreen] Error checking analysis status:', error);
          if (attempts > 10) {
            throw error;
          }
        }

        attempts++;
      }

      throw new Error('Xử lý video mất quá nhiều thời gian. Vui lòng thử lại.');
    } catch (e) {
      const errorMessage = e?.response?.data?.message || e.message || 'Đã xảy ra lỗi khi xử lý video';
      console.error('[PoseScreen] Video processing error:', errorMessage);
      Alert.alert('Lỗi', errorMessage);
      setDetectionStatus('idle');
      setIsProcessing(false);
    }
  };

  // ============================================
  // REAL-TIME EVALUATION
  // ============================================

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
    setCameraActive(true);
  };

  const stopRealTimeEvaluation = () => {
    setIsRealTimeMode(false);
    isRealTimeModeRef.current = false;
    setCameraActive(true);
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

  // ============================================
  // VIDEO HANDLING
  // ============================================

  const handleVideoClose = () => {
    setIsVideoMode(false);
    setVideoUri(null);
    setLastResult(null);
    setDetectionStatus('idle');
  };

  const handleVideoRepCountUpdate = (count) => {
    setRepCount(count);
    setLastVideoResult((prev) =>
      prev ? { ...prev, repCount: count } : prev
    );
  };

  const handleWatchProcessedVideo = () => {
    if (!lastVideoResult?.uri) return;
    setVideoUri(lastVideoResult.uri);
    setRepCount(lastVideoResult.repCount || 0);
    setIsVideoMode(true);
  };

  // ============================================
  // REP COUNTING LOGIC
  // ============================================

  const updateRepCount = (result) => {
    if (!result || !result.angles) return;

    const state = repStateRef.current;
    const angles = result.angles;
    let newPhase = null;

    switch (currentExercise) {
      case 'squats':
      case 'squat': {
        const avgKnee = angles.avgKnee || (angles.leftKnee + angles.rightKnee) / 2;
        if (avgKnee < 100) {
          newPhase = 'down';
        } else if (avgKnee > 130) {
          newPhase = 'up';
        } else {
          newPhase = 'middle';
        }
        break;
      }
      case 'push-ups': {
        if (state.consecutiveCorrectFrames < 3) {
          state.consecutiveCorrectFrames++;
          return;
        }
        if (state.lastPhase === 'down' && result.isCorrect) {
          newPhase = 'up';
        } else if (!state.lastCorrectState && result.isCorrect) {
          newPhase = 'down';
        }
        break;
      }
      default:
        return;
    }

    if (newPhase === 'up' && state.lastPhase === 'down') {
      setRepCount((prev) => prev + 1);
      state.consecutiveCorrectFrames = 0;
    } else if (newPhase === 'down') {
      state.consecutiveCorrectFrames++;
    } else if (newPhase !== state.lastPhase) {
      state.consecutiveCorrectFrames = 0;
    }

    state.lastPhase = newPhase;
    state.lastCorrectState = result.isCorrect;
  };

  // ============================================
  // STATUS INFO
  // ============================================

  const getStatusInfo = () => {
    switch (detectionStatus) {
      case 'scanning':
        return {
          text: 'Đang quét...',
          color: '#FFA500',
          icon: 'scan-circle',
          bgColor: 'rgba(255, 165, 0, 0.2)',
        };
      case 'correct':
        return {
          text: '✓ Tư thế đúng',
          color: '#10B981',
          icon: 'checkmark-circle',
          bgColor: 'rgba(16, 185, 129, 0.2)',
        };
      case 'incorrect':
        return {
          text: '✗ Tư thế sai',
          color: '#EF4444',
          icon: 'close-circle',
          bgColor: 'rgba(239, 68, 68, 0.2)',
        };
      case 'no_person':
        return {
          text: 'Không phát hiện người',
          color: '#6B7280',
          icon: 'person-outline',
          bgColor: 'rgba(107, 114, 128, 0.2)',
        };
      case 'detected':
        return {
          text: 'Đã phát hiện',
          color: '#3B82F6',
          icon: 'person',
          bgColor: 'rgba(59, 130, 246, 0.2)',
        };
      default:
        return {
          text: 'Chưa bắt đầu',
          color: '#9CA3AF',
          icon: 'ellipse-outline',
          bgColor: 'rgba(156, 163, 175, 0.1)',
        };
    }
  };

  // ============================================
  // RENDER VIDEO PLAYER
  // ============================================

  if (isVideoMode && videoUri) {
    return (
      <VideoPlayer
        videoUri={videoUri}
        exerciseName={currentExercise}
        user_id={user?.id}
        onRepCountUpdate={handleVideoRepCountUpdate}
        onClose={handleVideoClose}
      />
    );
  }

  // ============================================
  // RENDER PERMISSION SCREEN
  // ============================================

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

  // ============================================
  // RENDER MAIN SCREEN
  // ============================================

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.cameraWrap}>
        {cameraDevice ? (
          <Camera
            ref={cameraRef}
            style={styles.camera}
            device={cameraDevice}
            isActive={cameraActive}
            frameProcessor={frameProcessor}
            photo={true}
          />
        ) : (
          <View style={styles.cameraPlaceholder}>
            <Text>Camera không sẵn sàng</Text>
          </View>
        )}

        <View style={styles.switchRow}>
          <TouchableOpacity
            style={styles.switchBtn}
            onPress={() => setFacing((p) => (p === 'back' ? 'front' : 'back'))}
          >
            <Icon name="camera-reverse" size={18} color={colors.iconDefault} />
            <Text style={styles.switchText}>Đổi camera</Text>
          </TouchableOpacity>
        </View>

        {(isRealTimeMode || detectionStatus !== 'idle') && (
          <View
            style={[
              styles.statusOverlay,
              {
                backgroundColor: getStatusInfo().bgColor,
                borderColor: getStatusInfo().color,
              },
            ]}
          >
            <Icon
              name={getStatusInfo().icon}
              size={24}
              color={getStatusInfo().color}
              style={detectionStatus === 'scanning' ? styles.statusIconPulse : null}
            />
            <Text style={[styles.statusText, { color: getStatusInfo().color }]}>
              {getStatusInfo().text}
            </Text>
            {lastResult && lastResult.score !== undefined && detectionStatus !== 'scanning' && (
              <Text style={[styles.statusScore, { color: getStatusInfo().color }]}>
                Điểm: {Math.round((lastResult.score || 0) * 100)}/100
              </Text>
            )}
          </View>
        )}
      </View>

      <View style={styles.actions}>
        {!isRealTimeMode ? (
          <>
            <TouchableOpacity
              style={[styles.captureBtn, { marginTop: 0 }]}
              onPress={takeAndEvaluate}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Icon name="camera" size={22} color={colors.textOnPrimary} />
                  <Text style={styles.captureText}>Chụp ảnh đánh giá</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.captureBtn, styles.realTimeBtn, { marginTop: 10 }]}
              onPress={startRealTimeEvaluation}
              disabled={isProcessing || !hasPermission}
            >
              <Icon name="videocam" size={22} color={colors.textOnPrimary} />
              <Text style={styles.captureText}>Camera thời gian thực</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.captureBtn, { marginTop: 10, backgroundColor: colors.iconSuccess }]}
              onPress={pickAndEvaluate}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <ActivityIndicator color={colors.textOnPrimary} />
              ) : (
                <>
                  <Icon name="images" size={22} color={colors.textOnPrimary} />
                  <Text style={styles.captureText}>Chọn ảnh từ thư viện</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.captureBtn, { marginTop: 10, backgroundColor: colors.textSecondary }]}
              onPress={pickVideoAndEvaluate}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <ActivityIndicator color={colors.textWhite} />
              ) : (
                <>
                  <Icon name="film" size={22} color={colors.textWhite} />
                  <Text style={[styles.captureText, { color: colors.textWhite }]}>
                    Tải video lên đánh giá
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={[styles.captureBtn, styles.stopBtn]}
            onPress={stopRealTimeEvaluation}
          >
            <Icon name="stop-circle" size={22} color={colors.textWhite} />
            <Text style={[styles.captureText, { color: colors.textWhite }]}>
              Dừng nhận diện thời gian thực
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {isRealTimeMode && (
        <View style={styles.realTimeIndicator}>
          <View style={styles.pulseDot} />
          <Text style={styles.realTimeText}>Đang nhận diện tư thế thời gian thực...</Text>
        </View>
      )}

      {(isRealTimeMode || repCount > 0) && (
        <View style={styles.repCounterContainer}>
          <View style={styles.repCounterCircle}>
            <Text style={styles.repCounterNumber}>{repCount}</Text>
          </View>
          <Text style={styles.repCounterLabel}>Số lần tập</Text>
        </View>
      )}

      {lastVideoResult?.uri && !isVideoMode && (
        <View style={styles.videoSummaryBox}>
          <View style={styles.videoSummaryHeader}>
            <Icon name="film" size={22} color={colors.primary} />
            <Text style={styles.videoSummaryTitle}>Video đã xử lý</Text>
          </View>
          <Text style={styles.videoSummaryLine}>
            Động tác: {lastVideoResult.exerciseName || exerciseTitle}
          </Text>
          <Text style={styles.videoSummaryLine}>Số lần lặp lại: {lastVideoResult.repCount || 0}</Text>
          <TouchableOpacity
            style={[styles.captureBtn, styles.watchAgainBtn]}
            onPress={handleWatchProcessedVideo}
          >
            <Icon name="play-circle" size={22} color={colors.textOnPrimary} />
            <Text style={styles.captureText}>Xem lại video</Text>
          </TouchableOpacity>
        </View>
      )}

      {previewUri && (
        <View style={styles.resultWrap}>
          <View style={styles.imageContainer}>
            <Image
              source={{ uri: previewUri }}
              style={styles.preview}
              onLayout={(e) => {
                const { width, height } = e.nativeEvent.layout;
                if (width > 0 && height > 0) {
                  setImageDimensions({ width, height });
                }
              }}
              resizeMode="contain"
            />
          </View>

          {lastResult && (
            <View style={styles.resultBox}>
              <Text style={styles.resultTitle}>Kết quả</Text>
              <Text style={styles.resultLine}>
                Đúng tư thế: {lastResult.isCorrect ? 'Có' : 'Không'}
              </Text>
              <Text style={styles.resultLine}>
                Điểm: {Math.round((lastResult.score || 0) * 100)} / 100
              </Text>
              {lastResult.angles && (
                <View style={styles.anglesContainer}>
                  <Text style={styles.anglesTitle}>Góc đo:</Text>
                  {Object.entries(lastResult.angles).map(([key, value]) => (
                    <Text key={key} style={styles.resultLine}>
                      {key}: {Math.round(value)}°
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
};

const COLORS = {
  detected: {
    correct: '#51CF66',
    incorrect: '#FF6B6B',
  },
  standard: {
    point: '#4ECDC4',
  },
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  cameraWrap: { height: 360, backgroundColor: colors.black, position: 'relative' },
  camera: { flex: 1 },
  cameraPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.black,
  },
  switchRow: { position: 'absolute', right: 12, bottom: 12, zIndex: 10 },
  statusOverlay: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 2,
    zIndex: 10,
  },
  statusText: {
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
    flex: 1,
  },
  statusScore: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 8,
    opacity: 0.9,
  },
  statusIconPulse: {
    opacity: 0.8,
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  switchText: { color: colors.text, fontWeight: '600', marginLeft: 6 },
  actions: { padding: 16, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border },
  captureBtn: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  realTimeBtn: { backgroundColor: colors.iconWarning },
  stopBtn: { backgroundColor: colors.iconDanger },
  captureText: { color: colors.textOnPrimary, fontSize: 15, fontWeight: '600', marginLeft: 8 },
  watchAgainBtn: { marginTop: 16 },
  realTimeIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.iconWarning,
  },
  pulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.iconWarning,
    marginRight: 8,
  },
  realTimeText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  repCounterContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  repCounterCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
    marginBottom: 8,
  },
  repCounterNumber: {
    fontSize: 42,
    fontWeight: 'bold',
    color: colors.textOnPrimary,
  },
  repCounterLabel: {
    fontSize: 16,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  resultWrap: { padding: 16 },
  imageContainer: { position: 'relative', marginBottom: 12 },
  preview: { width: '100%', height: 220, borderRadius: 16 },
  resultBox: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    marginBottom: 12,
  },
  resultTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8, color: colors.text },
  resultLine: { fontSize: 14, color: colors.text, marginBottom: 4 },
  anglesContainer: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  anglesTitle: { fontSize: 14, fontWeight: '600', color: colors.textSecondary, marginBottom: 4 },
  videoSummaryBox: {
    backgroundColor: colors.card,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  videoSummaryHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  videoSummaryTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  videoSummaryLine: { fontSize: 14, color: colors.textSecondary, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  permissionText: { fontSize: 16, color: colors.text, marginBottom: 12 },
  primaryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryBtnText: { color: colors.textWhite, fontWeight: '700' },
});

export default PoseScreen;
