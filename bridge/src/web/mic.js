// Runs in the page's audio thread: hands on what the microphone hears, a block at a time.
registerProcessor(
  'mic',
  class extends AudioWorkletProcessor {
    process([input]) {
      if (input[0]) this.port.postMessage(input[0].slice());
      return true;
    }
  },
);
