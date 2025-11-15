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
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { Ionicons as Icon } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { poseAPI, videoAnalysisAPI } from '../services/api';
import PoseWebSocket from '../services/poseWebSocket';
import PoseAnalyzer from '../components/PoseDetector';
import VideoPlayer from '../components/VideoPlayer';
import PoseVisualization from '../components/PoseVisualization';
import colors from '../theme/colors';

const PoseScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { user } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState('camera'); // 'camera' or 'gallery'
  const cameraRef = useRef(null);

  // Request camera permission on mount
  useEffect(() => {
    if (!permission) requestPermission();
  }, [permission]);

  const handleTakePhoto = async () => {
    if (!cameraRef.current) return;
    try {
      setLoading(true);
      const photo = await cameraRef.current.takePictureAsync({ base64: true });
      await analyzePose(photo.base64 || photo.uri);
    } catch (error) {
      Alert.alert('Camera Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        aspect: [4, 3],
        quality: 1,
      });

      if (!result.canceled) {
        const imageUri = result.assets[0].uri;
        const base64 = await FileSystem.readAsStringAsync(imageUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await analyzePose(base64);
      }
    } catch (error) {
      Alert.alert('Gallery Error', error.message);
    }
  };

  const analyzePose = async (imageBase64) => {
    if (!imageBase64) {
      Alert.alert('Error', 'No image provided');
      return;
    }

    try {
      setLoading(true);
      const currentExercise = route.params?.exerciseName || 'squat';
      const response = await poseAPI.evaluate({
        user_id: user?.id,
        exerciseName: currentExercise,
        imageBase64: `data:image/jpeg;base64,${imageBase64}`,
      });
      setAnalysisResult(response.data);
      setSelectedImage(imageBase64);
    } catch (error) {
      Alert.alert('Analysis Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  if (!permission) {
    return (
      <View style={styles.container}>
        <Text style={styles.permissionText}>Camera permission required</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
          <Text style={styles.primaryBtnText}>Allow</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Pose Detection</Text>
        <Text style={styles.subtitle}>Analyze your posture</Text>
      </View>

      {/* Mode Selection */}
      <View style={styles.modeContainer}>
        <TouchableOpacity
          style={[styles.modeButton, mode === 'camera' && styles.modeButtonActive]}
          onPress={() => setMode('camera')}
        >
          <Icon name="camera" size={24} color={mode === 'camera' ? colors.primary : colors.textSecondary} />
          <Text style={[styles.modeButtonText, mode === 'camera' && styles.modeButtonTextActive]}>
            Camera
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.modeButton, mode === 'gallery' && styles.modeButtonActive]}
          onPress={() => setMode('gallery')}
        >
          <Icon name="images" size={24} color={mode === 'gallery' ? colors.primary : colors.textSecondary} />
          <Text style={[styles.modeButtonText, mode === 'gallery' && styles.modeButtonTextActive]}>
            Gallery
          </Text>
        </TouchableOpacity>
      </View>

      {/* Camera View */}
      {mode === 'camera' && (
        <View style={styles.cameraContainer}>
          <CameraView
            ref={cameraRef}
            style={styles.camera}
            facing="front"
            responsiveOrientationWhenOrientationLocked
          />
          <TouchableOpacity
            style={styles.captureButton}
            onPress={handleTakePhoto}
            disabled={loading}
          >
            <View style={styles.captureButtonInner} />
          </TouchableOpacity>
        </View>
      )}

      {/* Gallery Button */}
      {mode === 'gallery' && (
        <TouchableOpacity
          style={styles.galleryButton}
          onPress={handleSelectImage}
          disabled={loading}
        >
          <Icon name="image" size={32} color={colors.textWhite} />
          <Text style={styles.galleryButtonText}>Select Image from Gallery</Text>
        </TouchableOpacity>
      )}

      {/* Loading Indicator */}
      {loading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Analyzing pose...</Text>
        </View>
      )}

      {/* Analysis Result */}
      {analysisResult && (
        <View style={styles.resultContainer}>
          <Text style={styles.resultTitle}>Analysis Results</Text>
          
          {selectedImage && (
            <View style={styles.imageContainer}>
              <Image
                source={{ uri: `data:image/jpeg;base64,${selectedImage}` }}
                style={styles.resultImage}
              />
            </View>
          )}

          {analysisResult.keypoints && (
            <View style={styles.resultBox}>
              <Text style={styles.resultLine}>
                Correct Posture: {analysisResult.isCorrect ? 'Yes' : 'No'}
              </Text>
              <Text style={styles.resultLine}>
                Score: {Math.round((analysisResult.score || 0) * 100)} / 100
              </Text>

              {analysisResult.angles && (
                <View style={styles.anglesContainer}>
                  <Text style={styles.anglesTitle}>Detected Angles:</Text>
                  {Object.entries(analysisResult.angles).map(([key, value]) => (
                    <View key={key} style={styles.angleItem}>
                      <Text style={styles.angleLabel}>{key}</Text>
                      <Text style={styles.angleValue}>{value.toFixed(2)}°</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          <TouchableOpacity
            style={styles.newAnalysisButton}
            onPress={() => {
              setAnalysisResult(null);
              setSelectedImage(null);
            }}
          >
            <Text style={styles.newAnalysisButtonText}>New Analysis</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    padding: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.primary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  permissionText: {
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
    marginTop: 50,
  },
  modeContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
    marginVertical: 20,
    paddingHorizontal: 20,
  },
  modeButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.white,
  },
  modeButtonActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight || 'rgba(255, 107, 53, 0.1)',
  },
  modeButtonText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
    fontWeight: '600',
  },
  modeButtonTextActive: {
    color: colors.primary,
  },
  cameraContainer: {
    marginHorizontal: 20,
    marginVertical: 20,
    borderRadius: 12,
    overflow: 'hidden',
  },
  camera: {
    height: 300,
    backgroundColor: colors.textDark,
  },
  captureButton: {
    alignSelf: 'center',
    marginTop: 20,
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
  },
  captureButtonInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.textWhite,
  },
  galleryButton: {
    marginHorizontal: 20,
    marginVertical: 20,
    paddingVertical: 16,
    backgroundColor: colors.primary,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textWhite,
    marginTop: 8,
  },
  loadingContainer: {
    alignItems: 'center',
    marginVertical: 30,
  },
  loadingText: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 12,
  },
  resultContainer: {
    marginHorizontal: 20,
    marginVertical: 20,
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 16,
    elevation: 2,
  },
  resultTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.primary,
    marginBottom: 12,
  },
  imageContainer: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
  },
  resultImage: {
    width: '100%',
    height: 250,
    resizeMode: 'contain',
  },
  resultBox: {
    backgroundColor: colors.background,
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  resultLine: {
    fontSize: 14,
    color: colors.text,
    marginBottom: 4,
  },
  anglesContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  anglesTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  angleItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  angleLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  angleValue: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: 'bold',
  },
  newAnalysisButton: {
    marginTop: 16,
    paddingVertical: 12,
    backgroundColor: colors.primary,
    borderRadius: 8,
    alignItems: 'center',
  },
  newAnalysisButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textWhite,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    marginTop: 16,
  },
  primaryBtnText: {
    color: colors.textWhite,
    fontWeight: '700',
  },
});

export default PoseScreen;
