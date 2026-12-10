export interface RecordedAudio {
  base64: string;
  mimeType: string;
  durationMs: number;
  sizeBytes: number;
}

export type AudioCaptureErrorCode =
  | 'UNSUPPORTED'
  | 'PERMISSION_DENIED'
  | 'NO_MICROPHONE'
  | 'MICROPHONE_BUSY'
  | 'EMPTY_AUDIO'
  | 'RECORDING_FAILED';

export class AudioCaptureError extends Error {
  readonly code: AudioCaptureErrorCode;

  constructor(message: string, code: AudioCaptureErrorCode = 'RECORDING_FAILED') {
    super(message);
    this.name = 'AudioCaptureError';
    this.code = code;
  }
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
] as const;

const LEVEL_BAR_COUNT = 7;
const MIN_BAR_LEVEL = 0.12;
const MAX_BAR_LEVEL = 1.0;

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }

  for (const candidate of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }

  return '';
}

function normalizeAudioMimeType(rawMimeType: string): string {
  const lower = rawMimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) {
    return 'audio/mp4';
  }
  if (lower.includes('ogg')) {
    return 'audio/ogg';
  }
  if (lower.includes('wav')) {
    return 'audio/wav';
  }
  return 'audio/webm';
}

function createBaselineBars(): number[] {
  return Array.from({ length: LEVEL_BAR_COUNT }, () => MIN_BAR_LEVEL);
}

function mapGetUserMediaError(error: unknown): AudioCaptureError {
  if (error instanceof AudioCaptureError) {
    return error;
  }

  const errorName =
    typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string'
      ? error.name
      : '';

  switch (errorName) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new AudioCaptureError(
        'Microphone permission was denied. Please allow microphone access in your browser and try again.',
        'PERMISSION_DENIED',
      );
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return new AudioCaptureError(
        'No microphone was found on this device. Connect a microphone or use Type Urdu instead.',
        'NO_MICROPHONE',
      );
    case 'NotReadableError':
    case 'TrackStartError':
      return new AudioCaptureError(
        'Your microphone is currently in use by another app. Close it and try again.',
        'MICROPHONE_BUSY',
      );
    default:
      return new AudioCaptureError(
        'Could not start microphone recording. Please check your audio settings or use Type Urdu.',
        'RECORDING_FAILED',
      );
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    return bytesToBase64(new Uint8Array(buffer));
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') {
        reject(new AudioCaptureError('Failed to encode recorded audio.', 'RECORDING_FAILED'));
        return;
      }
      const commaIndex = reader.result.indexOf(',');
      resolve(commaIndex >= 0 ? reader.result.slice(commaIndex + 1) : reader.result);
    };
    reader.onerror = () => {
      reject(new AudioCaptureError('Failed to read recorded audio.', 'RECORDING_FAILED'));
    };
    reader.readAsDataURL(blob);
  });
}

export class WebAudioRecorder {
  private mediaStream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private levelFrameId: number | null = null;
  private chunks: Blob[] = [];
  private selectedMimeType = '';
  private startedAt = 0;
  private onLevelCallback: ((bars: number[]) => void) | null = null;

  get isRecording(): boolean {
    return this.mediaRecorder !== null && this.mediaRecorder.state === 'recording';
  }

  async start(onLevel?: (bars: number[]) => void): Promise<void> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      throw new AudioCaptureError(
        'Voice recording is not supported in this browser. Please use Type Urdu or Scan Register instead.',
        'UNSUPPORTED',
      );
    }

    this.cancel();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error: unknown) {
      throw mapGetUserMediaError(error);
    }

    this.mediaStream = stream;
    this.chunks = [];
    this.onLevelCallback = onLevel ?? null;
    this.selectedMimeType = pickSupportedMimeType();

    try {
      const recorderOptions: MediaRecorderOptions | undefined = this.selectedMimeType
        ? { mimeType: this.selectedMimeType }
        : undefined;
      const recorder = new MediaRecorder(stream, recorderOptions);
      this.mediaRecorder = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          this.chunks.push(event.data);
        }
      };

      this.setupAudioAnalyser(stream);
      this.startedAt = Date.now();
      recorder.start(250);
    } catch (error: unknown) {
      this.cleanupResources();
      throw mapGetUserMediaError(error);
    }
  }

  async stop(): Promise<RecordedAudio> {
    const recorder = this.mediaRecorder;
    if (!recorder) {
      throw new AudioCaptureError(
        'No active voice recording found. Tap Bol Kar Likhein to start speaking.',
        'RECORDING_FAILED',
      );
    }

    this.stopLevelMeter();
    const durationMs = Math.max(0, Date.now() - this.startedAt);
    const mimeHint = recorder.mimeType || this.selectedMimeType;

    try {
      await new Promise<void>((resolve, reject) => {
        if (recorder.state === 'inactive') {
          resolve();
          return;
        }

        recorder.onstop = () => resolve();
        recorder.onerror = () => {
          reject(
            new AudioCaptureError(
              'Recording stopped unexpectedly. Please try speaking again.',
              'RECORDING_FAILED',
            ),
          );
        };

        try {
          recorder.stop();
        } catch {
          reject(
            new AudioCaptureError(
              'Could not finalize voice recording. Please try again.',
              'RECORDING_FAILED',
            ),
          );
        }
      });

      const normalizedMimeType = normalizeAudioMimeType(mimeHint);
      const blob = new Blob(this.chunks, { type: normalizedMimeType });

      if (blob.size === 0) {
        throw new AudioCaptureError(
          'No speech was detected in the recording. Please speak closer to the microphone and try again.',
          'EMPTY_AUDIO',
        );
      }

      const base64 = await blobToBase64(blob);
      if (!base64) {
        throw new AudioCaptureError(
          'Recorded audio was empty. Please try recording again.',
          'EMPTY_AUDIO',
        );
      }

      return {
        base64,
        mimeType: normalizedMimeType,
        durationMs,
        sizeBytes: blob.size,
      };
    } finally {
      this.cleanupResources();
    }
  }

  cancel(): void {
    const recorder = this.mediaRecorder;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore recorder stop errors during cancellation.
        }
      }
    }

    this.cleanupResources();
  }

  private setupAudioAnalyser(stream: MediaStream): void {
    if (!this.onLevelCallback || typeof window === 'undefined') {
      return;
    }

    const AudioContextCtor =
      window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioContextCtor) {
      this.onLevelCallback(createBaselineBars());
      return;
    }

    try {
      const context = new AudioContextCtor();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);

      this.audioContext = context;
      this.analyserNode = analyser;

      const frequencyData = new Uint8Array(analyser.frequencyBinCount);
      const sampleLevels = () => {
        if (!this.analyserNode || !this.onLevelCallback) {
          return;
        }

        this.analyserNode.getByteFrequencyData(frequencyData);
        const bars = computeLevelBars(frequencyData);
        this.onLevelCallback(bars);
        this.levelFrameId = requestAnimationFrame(sampleLevels);
      };

      this.levelFrameId = requestAnimationFrame(sampleLevels);
    } catch {
      // Keep recording functional even if Web Audio analyser cannot initialize.
      this.onLevelCallback(createBaselineBars());
    }
  }

  private stopLevelMeter(): void {
    if (this.levelFrameId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.levelFrameId);
    }
    this.levelFrameId = null;

    if (this.onLevelCallback) {
      this.onLevelCallback(createBaselineBars());
    }
  }

  private cleanupResources(): void {
    this.stopLevelMeter();
    this.onLevelCallback = null;
    this.mediaRecorder = null;
    this.analyserNode = null;
    this.chunks = [];
    this.selectedMimeType = '';
    this.startedAt = 0;

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {
          // Ignore close errors if context is already closing.
        });
      }
    }
  }
}

function computeLevelBars(frequencyData: Uint8Array): number[] {
  if (frequencyData.length === 0) {
    return createBaselineBars();
  }

  // Focus on lower/mid vocal frequencies (bins 1..28) for grounded speech responsiveness.
  const startBin = 1;
  const usableBins = Math.max(LEVEL_BAR_COUNT, Math.min(28, frequencyData.length - startBin));
  const binsPerBar = Math.max(1, Math.floor(usableBins / LEVEL_BAR_COUNT));
  const bars: number[] = [];

  for (let i = 0; i < LEVEL_BAR_COUNT; i += 1) {
    const binStart = startBin + i * binsPerBar;
    const binEnd = Math.min(frequencyData.length, binStart + binsPerBar);
    let sum = 0;
    let count = 0;

    for (let bin = binStart; bin < binEnd; bin += 1) {
      sum += frequencyData[bin] ?? 0;
      count += 1;
    }

    const average = count > 0 ? sum / count / 255 : 0;
    const boosted = Math.min(MAX_BAR_LEVEL, average * 1.45);
    const normalized = Math.max(MIN_BAR_LEVEL, Math.min(MAX_BAR_LEVEL, boosted));
    bars.push(Number(normalized.toFixed(3)));
  }

  return bars;
}
