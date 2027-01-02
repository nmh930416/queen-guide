"use strict";
// 한영 키를 잘못 두고 쳐도 찾게 합니다. QueenSight의 HudTyping.cs와 같은 규칙입니다.
// 입력한 글자는 바꾸지 않고, 그대로 찾아서 없을 때만 다른 읽기를 차례로 시험합니다.
(() => {
  const lead = "r R s e E f a q Q t T d w W c z x v g".split(" "), vowel = "k o i O j p u P h hk ho hl y n nj np nl b m ml l".split(" ");
  const tail = " r R rt s sw sg e f fr fa fq ft fx fv fg a q qt t T d w c z x v g".split(" ");
  const jamo = Object.fromEntries("ㄱr ㄲR ㄳrt ㄴs ㄵsw ㄶsg ㄷe ㄸE ㄹf ㄺfr ㄻfa ㄼfq ㄽft ㄾfx ㄿfv ㅀfg ㅁa ㅂq ㅃQ ㅄqt ㅅt ㅆT ㅇd ㅈw ㅉW ㅊc ㅋz ㅌx ㅍv ㅎg ㅏk ㅐo ㅑi ㅒO ㅓj ㅔp ㅕu ㅖP ㅗh ㅘhk ㅙho ㅚhl ㅛy ㅜn ㅝnj ㅞnp ㅟnl ㅠb ㅡm ㅢml ㅣl".split(" ").map(pair => [pair[0], pair.slice(1)]));
  const keys = text => [...text].map(c => {
    const n = c.charCodeAt(0) - 44032;
    return n >= 0 && n < 11172 ? lead[Math.floor(n / 588)] + vowel[Math.floor(n / 28) % 21] + tail[n % 28] : jamo[c] || c;
  }).join("");
  // 친 자판을 두벌식 한글로 읽습니다. zhzmtm은 코크스입니다.
  function hangul(text) {
    if (!/[a-z]/i.test(text) && !/[ㅏ-ㅣ]/.test(text)) return null;
    let typed = keys(/[a-z]/.test(text) ? text : text.replace(/[A-Z]/g, c => c.toLowerCase())).replace(/[A-Z]/g, c => "REQTWOP".includes(c) ? c : c.toLowerCase()), made = "";
    const has = (list, part) => part && list.includes(part);
    for (let i = 0; i < typed.length;) {
      const first = lead.indexOf(typed[i]);
      let size = has(vowel, typed.slice(i + 1, i + 3)) && typed.length > i + 2 ? 2 : has(vowel, typed[i + 1]) ? 1 : 0;
      if (first < 0 || !size) { made += Object.keys(jamo).find(c => jamo[c] === typed[i]) || typed[i]; i++; continue; }
      const middle = vowel.indexOf(typed.slice(i + 1, i + 1 + size));
      i += 1 + size;
      // 모음 앞의 자음은 다음 글자의 첫소리입니다.
      const ends = count => typed.length >= i + count && has(tail, typed.slice(i, i + count)) && !has(vowel, typed[i + count]);
      const last = ends(2) ? 2 : ends(1) ? 1 : 0;
      made += String.fromCharCode(44032 + (first * 21 + middle) * 28 + (last ? tail.indexOf(typed.slice(i, i + last)) : 0));
      i += last;
    }
    return made === text ? null : made;
  }
  function ways(text) {
    const list = [text, hangul(text), hangul(text.toLowerCase())], latin = keys(text), end = text.charCodeAt(text.length - 1) - 44032;
    if (latin !== text && latin.length > 1) list.push(latin.toLowerCase());
    // 아직 다 치지 않은 글자: "콬"은 "코크"를 치는 중입니다.
    if (end >= 0 && end < 11172 && end % 28) list.push(text.slice(0, -1) + String.fromCharCode(44032 + end - end % 28));
    return [...new Set(list.filter(Boolean))];
  }
  // 찾는 것이 나오는 첫 번째 읽기를 돌려줍니다. 아무것도 없으면 친 그대로입니다.
  function pick(text, test, fix = value => value) {
    text = String(text ?? "").trim();
    for (const way of text ? ways(text) : []) { const value = fix(way); if (value && test(value)) return value; }
    return fix(text);
  }
  window.QueenTyping = { keys, hangul, ways, pick };
})();