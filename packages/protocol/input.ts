// Version 2 input stream: 8 bytes per run of identical control input.
export type Input={count:number;seq:number;gas:number;brake:number;steer:number};
export function quantize(gas:number,brake:number,steer:number){
 return {gas:Math.round(Math.max(0,Math.min(1,gas))*255)/255,brake:Math.round(Math.max(0,Math.min(1,brake))*255)/255,steer:Math.round(Math.max(-1,Math.min(1,steer))*127)/127};
}
export function encodeInput(input:Input){
 const b=new ArrayBuffer(8),v=new DataView(b);v.setUint8(0,2);v.setUint8(1,input.count);v.setUint16(2,input.seq,true);v.setUint8(4,Math.round(input.gas*255));v.setUint8(5,Math.round(input.brake*255));v.setInt8(6,Math.round(input.steer*127));return b;
}
export function decodeInput(bytes:ArrayBufferView):Input|null{
 if(bytes.byteLength!==8)return null;const v=new DataView(bytes.buffer,bytes.byteOffset,8),count=v.getUint8(1),s=v.getInt8(6);
 if(v.getUint8(0)!==2||count<1||count>12||s===-128||v.getUint8(7)!==0)return null;
 return {count,seq:v.getUint16(2,true),gas:v.getUint8(4)/255,brake:v.getUint8(5)/255,steer:s/127};
}

// Protocol 5: concatenate up to eight existing fixed-size input records in one WS message.
export function decodeInputs(bytes:ArrayBufferView):Input[]|null{
 if(!bytes.byteLength||bytes.byteLength%8!==0||bytes.byteLength>64)return null;
 const inputs:Input[]=[];let ticks=0;
 for(let i=0;i<bytes.byteLength;i+=8){
  const input=decodeInput(new Uint8Array(bytes.buffer,bytes.byteOffset+i,8));if(!input)return null;
  if(inputs.length&&input.seq!==inputs[inputs.length-1].seq+inputs[inputs.length-1].count)return null;
  ticks+=input.count;if(ticks>48)return null;inputs.push(input);
 }
 return inputs;
}
