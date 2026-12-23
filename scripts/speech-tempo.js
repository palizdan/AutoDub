// Windowed, correlation-aligned overlap-add. Changes duration without changing
// the sample rate/pitch. Input/output are signed PCM16. Pure function for QA.
function stretchSpeech(input, speed, rate) {
  speed = Math.max(.85, Math.min(1.25, Number(speed) || 1));
  if (speed === 1 || input.length < rate * .065) return input;
  const hop = Math.round(rate * .018), frame = hop * 2;
  const search = Math.round(rate * .007), count = Math.round(input.length / speed);
  const output = new Float32Array(count + frame);
  const weight = new Float32Array(count + frame);
  let out = 0;
  while (out < count) {
    const expected = Math.min(input.length - frame, Math.max(0, Math.round(out * speed)));
    let best = expected, bestScore = -Infinity;
    if (out > 0) {
      for(let pos=Math.max(0,expected-search);pos<=Math.min(input.length-frame,expected+search);pos+=3) {
        let cross=0,a=1,b=1;
        for(let i=0;i<hop;i+=4){const x=output[out+i]/Math.max(weight[out+i],.001),y=input[pos+i];cross+=x*y;a+=x*x;b+=y*y;}
        const score=cross/Math.sqrt(a*b)-Math.abs(pos-expected)/Math.max(search,1)*.025;
        if(score>bestScore){bestScore=score;best=pos;}
      }
    }
    for(let i=0;i<frame && best+i<input.length;i++){const w = i<hop ? (out===0?1:i/hop) : (frame-i)/hop;output[out+i]+=input[best+i]*w;weight[out+i]+=w;}
    out+=hop;
  }
  const result=new Int16Array(count);
  for(let i=0;i<count;i++)result[i]=Math.round(Math.max(-32768,Math.min(32767,output[i]/Math.max(weight[i],.001))));
  return result;
}
