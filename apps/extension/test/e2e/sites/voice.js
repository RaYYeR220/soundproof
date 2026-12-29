// Reads the recogniser while loading, like most sites do.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
document.getElementById('talk').onclick = () => {
  const r = new Recognition();
  r.onresult = (e) => {
    const text = e.results[0][0].transcript;
    document.getElementById('heard').textContent = text;
    speechSynthesis.speak(new SpeechSynthesisUtterance(`Results for ${text}`));
  };
  r.start();
};
