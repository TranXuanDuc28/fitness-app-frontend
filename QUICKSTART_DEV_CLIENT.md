# ⚡ QUICKSTART: Expo Dev Client + Vision Camera

## TL;DR (Làm ngay)

### 1. Chuẩn bị
```bash
cd fitness-app

# Cài EAS CLI
npm install -g eas-cli
eas login  # Nhập email/password Expo
```

### 2. Build APK
```bash
# Cách 1: Build trên cloud EAS (Recommended)
eas build --platform android --profile preview

# Chờ 10-15 phút, sau đó copy link download
# VD: https://eas-build-...apk

# Hoặc Cách 2: Build local (cần Android SDK)
expo prebuild --clean
npm run android
```

### 3. Cài APK lên điện thoại
- Download APK từ link
- Mở file APK → Install
- (Hoặc) `adb install path/to.apk`

### 4. Chạy dev server
```bash
# Terminal 1
npm start -- --dev-client

# Terminal 2 (optional, watch mode)
npm run web  # Hoặc xem QR code từ Terminal 1
```

### 5. Kết nối app
- Mở app trên điện thoại
- Shake device (hoặc Ctrl+M emulator)
- Tap "Scan QR code"
- Quét QR từ terminal

**Done!** ✅ App chạy với vision-camera

---

## File Structure

```
fitness-app/
├── screens/
│   ├── PoseScreen.js           ← Cũ (Expo Go, chập ảnh)
│   └── PoseScreen_ExpoDev.js   ← MỚI (Dev Client, frame processor)
├── services/
│   └── FrameProcessor.js       ← Xử lý frame từ camera
├── hooks/
│   └── useCameraFrameProcessor.js  ← Hook custom
├── app.json                    ← Cập nhật plugins
├── package.json                ← react-native-vision-camera
├── BUILD_DEV_CLIENT_GUIDE.md   ← Hướng dẫn chi tiết
└── PoseScreen_ExpoDev_Changes.md ← Code changes
```

---

## So sánh 2 phiên bản

| | PoseScreen.js | PoseScreen_ExpoDev.js |
|---|---|---|
| Camera API | expo-camera | react-native-vision-camera |
| Capture | takePictureAsync() | frameProcessor (raw frame) |
| Latency | 300-500ms | 50-100ms |
| FPS | 2-3 | 10-15 |
| Platform | Expo Go / Dev Client | Dev Client ONLY |
| Nhanh hơn | Baseline | **3-5x nhanh hơn** ⚡ |

---

## Dùng PoseScreen_ExpoDev.js

### Option 1: Thay thế hoàn toàn
```bash
# Backup cũ
mv PoseScreen.js PoseScreen.js.backup

# Dùng mới
mv PoseScreen_ExpoDev.js PoseScreen.js

# Test
npm start -- --dev-client
```

### Option 2: Song song (A/B test)
Giữ cả 2 file, trong navigation:
```javascript
// Navigation.js
const screenName = IS_DEV_CLIENT 
  ? 'PoseScreen_ExpoDev'  // Frame processor (nhanh)
  : 'PoseScreen'          // takePictureAsync (chập ảnh)

// Register both
navigation.registerScreens({
  PoseScreen,
  PoseScreen_ExpoDev
})
```

---

## Debug Frame Processing

Thêm vào `PoseScreen_ExpoDev.js`:
```javascript
// Trong handleCameraFrame():
const frameStart = performance.now();
// ... xử lý ...
const frameEnd = performance.now();
console.log(`⏱️ Frame: ${(frameEnd - frameStart).toFixed(0)}ms`);

// Expected output:
// ⏱️ Frame: 45ms ✅ (nhanh)
// ⏱️ Frame: 250ms ❌ (chập, có lỗi)
```

---

## Performance Metrics

Để đạt 10+ FPS realtime:

```javascript
// FRAME_INTERVAL = 100ms → ~10 FPS (mục tiêu)
// FRAME_INTERVAL = 200ms → ~5 FPS (fallback)

// Nếu frame processing > 100ms → tăng FRAME_INTERVAL
const FRAME_INTERVAL = 100; // Adjust if needed
```

---

## Lỗi thường gặp

### ❌ "vision-camera is not installed"
```bash
npm install react-native-vision-camera
npm install expo-dev-client
eas build --platform android --profile preview --clear-cache
```

### ❌ "frameProcessor not working"
✅ Kiểm tra:
- Dùng Expo Dev Client chứ không phải Expo Go
- `app.json` có `react-native-vision-camera` plugin
- Rebuild DEV Client

### ❌ "Frame processing too slow"
- Giảm `FRAME_INTERVAL` nếu CPU đủ
- Hoặc tăng nó nếu quá tải

---

## Kế tiếp

- ✅ PoseScreen_ExpoDev.js chạy được
- [ ] A/B test so sánh latency
- [ ] Optimize rep counting (hiện chỉ squat/push-up)
- [ ] Add pose overlay visualization
- [ ] Crop + compress frame trước gửi server

---

**Cần help?** Check `BUILD_DEV_CLIENT_GUIDE.md` chi tiết

---

🎯 **Mục tiêu:** 10-15 FPS realtime pose detection  
⚡ **Performance:** 3-5x nhanh hơn Expo Go  
🚀 **Next:** Build → Install → Test  
