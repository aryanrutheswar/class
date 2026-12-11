import React, { useEffect, useRef, useState } from "react";
import { Camera, Check, RotateCcw, X } from "lucide-react";

export default function CameraCaptureModal({ open, onClose, onCapture }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const [error, setError] = useState("");
  const [capturedUrl, setCapturedUrl] = useState("");
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [starting, setStarting] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setError("");
    setCapturedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    setCapturedBlob(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera capture is not supported in this browser. Please select from gallery.");
      return;
    }

    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setError("Camera permission denied or no camera available. You can still upload from your device gallery.");
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (open) {
      startCamera();
    } else {
      stopStream();
      setCapturedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      setCapturedBlob(null);
      setError("");
    }
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        stopStream();
        setCapturedBlob(blob);
        setCapturedUrl(URL.createObjectURL(blob));
      },
      "image/jpeg",
      0.92
    );
  };

  const handleConfirm = () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], `camera-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    onCapture(file);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/90 flex flex-col items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Device camera"
    >
      <div className="w-full max-w-md rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 flex flex-col">
        <div className="px-4 py-3 flex items-center justify-between border-b border-zinc-800 text-white">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Camera size={16} style={{ color: "var(--accent-color)" }} />
            <span>Take Photo</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="p-1.5 rounded-lg hover:bg-zinc-800 cursor-pointer text-zinc-300"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative bg-black aspect-[3/4] flex items-center justify-center overflow-hidden">
          {error ? (
            <div className="p-6 text-center text-xs text-rose-400 space-y-3">
              <p>{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Captured preview"
              className="w-full h-full object-contain"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-zinc-400">
                  Starting camera...
                </div>
              )}
            </>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {!error && (
          <div className="p-4 flex items-center justify-center gap-3 bg-zinc-950 border-t border-zinc-800">
            {capturedUrl ? (
              <>
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-zinc-800 text-white cursor-pointer"
                >
                  <RotateCcw size={14} />
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="cc-btn-accent px-5 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check size={14} />
                  Use Photo
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={starting}
                onClick={handleSnap}
                aria-label="Capture photo"
                className="w-14 h-14 rounded-full border-4 border-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "var(--accent-color)" }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
