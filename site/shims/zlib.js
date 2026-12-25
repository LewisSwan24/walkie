const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(data, value = 0) {
  let c = ~value >>> 0;
  for (const b of data) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
export const deflateSync = () => {
  throw new Error('pictures are not part of this demo');
};
export default { crc32, deflateSync };
