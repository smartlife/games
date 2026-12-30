let cameraRequest;

// All screens in a game use one camera stream. A failed permission request may be retried.
export function getCameraStream() {
  if (!cameraRequest) {
    cameraRequest = navigator.mediaDevices.getUserMedia({ video: true }).catch(error => {
      cameraRequest = undefined;
      throw error;
    });
  }
  return cameraRequest;
}

// Wait until the video exposes its source dimensions for the game's canvas.
export async function attachCamera(video, stream) {
  if (video.srcObject !== stream) video.srcObject = stream;
  await video.play();
  if (video.readyState < 1) {
    await new Promise(resolve => video.addEventListener('loadedmetadata', resolve, { once: true }));
  }
}

// Release the cached tracks once the current game no longer needs its camera.
export async function releaseCameraStream(stream) {
  if (!stream) return;
  if (await cameraRequest === stream) cameraRequest = undefined;
  for (const track of stream.getTracks()) track.stop();
}
