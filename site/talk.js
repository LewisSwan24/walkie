// Before the conversation page begins: its server is in the page around this one (local.js), so its requests go there.
const home = parent.walkieDemo;
document.querySelector('meta[name="walkie"]').content = home.token;
window.fetch = (path, options) => home.fetch(path, options);
window.AudioWorkletNode = undefined; // no microphone here: nothing in this page could understand it
