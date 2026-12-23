// pcm-processor.js — Send raw Float32 channel data to main thread
class PCMProcessor extends AudioWorkletProcessor {
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input && input.length > 0 && input[0].length > 0) {
      // Send a copy of the Float32 channel data
      const channelData = input[0];
      const copy = new Float32Array(channelData.length);
      for (let i=0;i<copy.length;i++){let sum=0;for(const c of input)sum+=c[i];copy[i]=sum/input.length;}
      this.port.postMessage(copy.buffer, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor('pcm-processor', PCMProcessor);
