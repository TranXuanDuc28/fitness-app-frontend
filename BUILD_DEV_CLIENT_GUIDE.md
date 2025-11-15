# 🚀 Hướng dẫn Build & Run Expo Dev Client

## Tại sao phải dùng Expo Dev Client?

- ✅ Hỗ trợ `react-native-vision-camera` (frameProcessor)
- ✅ Lấy frame trực tiếp từ camera (nhanh hơn 3-5 lần)
- ✅ Realtime pose detection mượt hơn
- ❌ Expo Go không hỗ trợ native modules

---

## 1️⃣ CÀI ĐẶT BAN ĐẦU

### 1.1 Cài đặt CLI tools

```bash
# EAS CLI (Expo Application Services - build cloud service)
npm install -g eas-cli

# hoặc nếu đã cài, update lên phiên bản mới nhất
npm install -g eas-cli@latest

# Kiểm tra phiên bản
eas --version  # => eas/x.x.x
```

### 1.2 Login vào Expo

```bash
# Nếu chưa có tài khoản, tạo tại https://expo.dev
eas login

# Nhập email và password
# ✅ Login thành công khi thấy message "Logged in as <your-email>"
```

### 1.3 Kiểm tra setup

```bash
cd fitness-app
eas whoami  # Hiển thị email đã login
```

---

## 2️⃣ BUILD DEV CLIENT

### 2.1 Build cho Android (dùng EAS Cloud)

```bash
cd fitness-app

# Lựa chọn 1: Build trên cloud (nhanh, dễ)
eas build --platform android --profile preview

# Thời gian: 10-15 phút tùy vào server
# Output: APK link sẽ được in ra
```

### 2.2 Build cho Android (local - optional)

```bash
# Yêu cầu:
# - JDK 11+ (kiểm tra: java -version)
# - Android SDK (kiểm tra: echo %ANDROID_HOME%)

cd fitness-app

# Prebuild RN project
expo prebuild --clean

# Build APK
npm run android  # hoặc `expo run:android`

# Thời gian: 20-30 phút lần đầu
```

### 2.3 Build cho iOS (chỉ trên Mac)

```bash
# Yêu cầu: Mac + Xcode
cd fitness-app
eas build --platform ios --profile preview
```

---

## 3️⃣ CÀI ĐẶT VÀ CHẠY APP

### 3.1 Sau khi build thành công

1. **Từ EAS Cloud:**
   - Sẽ nhận được link download APK
   - Download APK về máy
   - Mở file APK trên điện thoại → Install

2. **Từ Build Local:**
   - APK sẽ được install tự động
   - Nếu lỗi, manual install:
   ```bash
   adb install path/to/app-release.apk
   ```

### 3.2 Chạy Metro bundler

```bash
cd fitness-app

# Terminal 1: Chạy Metro
npm start -- --dev-client

# Output:
# › Metro waiting on exp://...
# › Using address 192.168.x.x:8081
# › Press ? for help menu
```

### 3.3 Kết nối app tới bundler

```
Trên điện thoại (sau khi install app):
1. Mở ứng dụng  
2. Shaking device (hoặc Ctrl+M trên emulator)
3. Tap "Scan QR code"
4. Quét QR code từ terminal

hoặc:
1. Mở terminal
2. Nhấn "c" để input connection URL
3. Nhập: exp://192.168.x.x:8081
4. App sẽ reload
```

---

## 4️⃣ TROUBLESHOOTING

### ❌ Lỗi: "vision-camera is not installed"

```bash
# Giải pháp:
npm install react-native-vision-camera
npm install expo-dev-client

# Nếu vẫn lỗi:
rm -rf node_modules package-lock.json
npm install --legacy-peer-deps

# Rebuild:
eas build --platform android --profile preview --clear-cache
```

### ❌ Lỗi: "Camera permission denied"

```bash
# Kiểm tra app.json plugins có chứa react-native-vision-camera:
"plugins": [
  ["react-native-vision-camera", {...}]
]

# Rebuild nếu chưa có
```

### ❌ Lỗi: "adb: command not found"

```bash
# Android SDK không được cài, hoặc PATH chưa set
# Cài Android Studio: https://developer.android.com/studio

# Hoặc set ANDROID_HOME:
# Windows:
setx ANDROID_HOME "C:\Users\<username>\AppData\Local\Android\sdk"
setx PATH "%PATH%;%ANDROID_HOME%\platform-tools"

# Restart terminal và test lại
adb version
```

### ❌ Lỗi: "Build failed on EAS"

```bash
# Xóa cache EAS:
eas build --platform android --profile preview --clear-cache

# hoặc check logs:
eas build:list  # Xem build history
eas build:view <build-id>  # Xem chi tiết build
```

### ❌ Frame processor không chạy

```bash
# Kiểm tra:
1. Có dùng Expo Dev Client? (không phải Expo Go)
2. Có cài react-native-reanimated?
3. app.json có plugins react-native-vision-camera?

# Fix:
npm install react-native-reanimated --save
npm install react-native-worklets --save
eas build --platform android --profile preview --clear-cache
```

---

## 5️⃣ PERFORMANCE CHECK

Sau khi app chạy, kiểm tra:

```javascript
// Trong PoseScreen_ExpoDev.js, thêm debug log:
const handleCameraFrame = async (frame) => {
  const start = performance.now();
  // ... xử lý frame ...
  const end = performance.now();
  console.log(`⏱️ Frame processing: ${(end - start).toFixed(0)}ms`);
};

// Expected:
// takePictureAsync: 300-500ms ❌
// frameProcessor: 50-100ms ✅
```

---

## 6️⃣ BUILD PROFILES

### app.json `build.preview` (Dev):
- Dùng cho development
- Không optimize, debug logs active
- APK size: ~100-150MB

### app.json `build.production` (Release):
- Dùng cho production
- Optimize, debug logs tắt
- APK size: ~50-80MB
- Build command: `eas build --platform android --profile production`

---

## 7️⃣ GIT SETUP

Thêm vào `.gitignore`:
```
node_modules/
.expo/
.eas/
dist/
.expo-shared/
android/
ios/
*.apk
*.ipa
```

---

## 8️⃣ NEXT STEPS

✅ Build xong!

Bây giờ:
1. **Test camera realtime** → PoseScreen_ExpoDev.js → "Camera thời gian thực"
2. **So sánh performance** → Kiểm tra log: Nhanh hơn mấy lần?
3. **Optimize frame interval** → Thay `FRAME_INTERVAL = 100` ms nếu cần

---

## 📊 PERFORMANCE COMPARISON

| Phương pháp | Latency | FPS | Notes |
|---|---|---|---|
| `takePictureAsync()` | 300-500ms | 2-3 | Chậm, Expo Go được |
| `frameProcessor` | 50-100ms | 10-15 | Nhanh ⚡, Dev Client cần |
| Server WebSocket | +100ms | -  | Thêm network latency |
| **Total realtime** | ~200-300ms | 5-7 | Practical realtime |

---

## 🔗 RESOURCES

- [Expo Dev Client Docs](https://docs.expo.dev/clients/introduction/)
- [Vision Camera Docs](https://mrousavy.com/react-native-vision-camera/)
- [EAS Build Docs](https://docs.expo.dev/build/introduction/)
- [React Native Reanimated](https://docs.swmansion.com/react-native-reanimated/)

---

## ❓ FAQ

**Q: Tại sao build lâu lần đầu?**
A: Native modules cần compile. Lần tiếp theo nhanh hơn vì cache.

**Q: Có thể chạy trên emulator?**
A: Được, nhưng chậm. Nên dùng physical device.

**Q: Dev Client APK có thể chia sẻ được không?**
A: Được, nhưng cần quét QR code để kết nối Metro bundler.

**Q: Muốn release lên Play Store?**
A: Build với `--profile production`, sign APK, upload lên Play Store.

---

**Viết bởi: AI Assistant**  
**Ngày: 2025-11-14**  
**Version: 1.0**
