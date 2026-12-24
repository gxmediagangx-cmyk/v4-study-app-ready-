/**
 * Off-main-thread PCM capture AudioWorkletProcessor for Ruvo live voice dictation.
 * Accumulates mono Float32 samples into 4096-sample chunks (~85ms at 48kHz) and
 * transfers each buffer zero-copy to the main thread for 16kHz downsampling.
 */
const CHUNK_SIZE = 4096;

class RuvoPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(CHUNK_SIZE);
    this._offset = 0;
    this._stopped = false;

    this.port.onmessage = (event) => {
      const msg = event && event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'flush') {
        this._flush();
      } else if (msg.type === 'stop') {
        this._flush();
        this._stopped = true;
      }
    };
  }

  _flush() {
    if (this._offset <= 0) return;
    const partial = this._buffer.slice(0, this._offset);
    this._offset = 0;
    this.port.postMessage(partial.buffer, [partial.buffer]);
  }

  process(inputs) {
    if (this._stopped) return false;
    const input = inputs && inputs[0];
    if (!input || !input[0]) return true;

    const channel = input[0];
    let readIdx = 0;

    while (readIdx < channel.length) {
      const remaining = CHUNK_SIZE - this._offset;
      const toCopy = Math.min(remaining, channel.length - readIdx);
      this._buffer.set(channel.subarray(readIdx, readIdx + toCopy), this._offset);
      this._offset += toCopy;
      readIdx += toCopy;

      if (this._offset >= CHUNK_SIZE) {
        const chunk = this._buffer;
        this._buffer = new Float32Array(CHUNK_SIZE);
        this._offset = 0;
        this.port.postMessage(chunk.buffer, [chunk.buffer]);
      }
    }

    return true;
  }
}

registerProcessor('ruvo-pcm-capture-processor', RuvoPcmCaptureProcessor);
