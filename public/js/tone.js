// Dual-Mode Tone Engine (Batman / Alfred / Minimal) + Spoken "Alfred Briefing" via Web Speech Synthesis.

const TONES = {
  batman: {
    name: 'Batman',
    greeting: (name) => `Gotham is awake. Execute.`,
    openEmpty: 'Zero open targets. Stay sharp.',
    briefLead: 'Mission briefing.',
    sosPrompt: 'Do not surrender a disciplined streak for ten seconds of cheap comfort.',
    speakText: ({ sleep, chain, openCount, topTask }) =>
      `Mission briefing. ${sleep > 0 ? `You logged ${sleep} hours of sleep.` : 'Sleep is not logged yet.'} Current chain: ${chain} days. ${openCount} open items before 23:00. ${topTask ? `Primary target: ${topTask}.` : 'Pick your primary target and execute.'}`
  },
  alfred: {
    name: 'Alfred',
    greeting: () => `Good day, sir. Shall we make it count?`,
    openEmpty: 'All clear for now, sir. Might I suggest a brief respite?',
    briefLead: 'Good morning, sir.',
    sosPrompt: 'Take a breath, sir. You have come far too far to undo this evening.',
    speakText: ({ sleep, chain, openCount, topTask }) =>
      `Good day, sir. ${sleep > 0 ? `I note ${sleep} hours of sleep.` : 'Do remember to log your rest.'} Your unbroken chain stands at ${chain} days, with ${openCount} items remaining before eleven. ${topTask ? `May I suggest beginning with: ${topTask}.` : 'Your slate is wonderfully clear.'}`
  },
  minimal: {
    name: 'Minimal',
    greeting: () => `Today`,
    openEmpty: 'No open tasks.',
    briefLead: 'Daily status.',
    sosPrompt: 'Pause 60 seconds before deciding.',
    speakText: ({ sleep, chain, openCount, topTask }) =>
      `Status. Sleep ${sleep} hours. Chain ${chain} days. ${openCount} open tasks. ${topTask ? `Next: ${topTask}.` : ''}`
  }
};

export function getTone(preset) {
  return TONES[preset] || TONES.batman;
}

export function speakBriefing({ tonePreset, sleep = 0, chain = 0, openCount = 0, topTask = '' }) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const tone = getTone(tonePreset);
    const utt = new SpeechSynthesisUtterance(tone.speakText({ sleep, chain, openCount, topTask }));
    utt.rate = tonePreset === 'batman' ? 0.92 : 0.98;
    utt.pitch = tonePreset === 'batman' ? 0.80 : tonePreset === 'alfred' ? 0.92 : 1.0;
    const voices = window.speechSynthesis.getVoices() || [];
    const pick = tonePreset === 'alfred'
      ? voices.find((v) => /en-GB|British|Daniel|George/i.test(`${v.lang} ${v.name}`))
      : voices.find((v) => /en-/i.test(v.lang));
    if (pick) utt.voice = pick;
    window.speechSynthesis.speak(utt);
    return true;
  } catch {
    return false;
  }
}
