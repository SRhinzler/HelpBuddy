const randomDigits = (count) => {
  const values = new Uint32Array(count);
  crypto.getRandomValues(values);
  let out = '';
  for (let i = 0; i < count; i += 1) out += String(values[i] % 10);
  return out;
};

export const newSessionId = () => randomDigits(9);
export const newSessionPassword = () => randomDigits(6);

export const peerIdFor = (id) => `hb-${String(id).replace(/\D/g, '')}`;

export const digitsOnly = (value, max = 9) =>
  String(value || '').replace(/\D/g, '').slice(0, max);

export const formatId = (value) => {
  const d = digitsOnly(value, 9);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join(' ');
};

export const formatPassword = (value) => {
  const d = digitsOnly(value, 6);
  return [d.slice(0, 3), d.slice(3, 6)].filter(Boolean).join(' ');
};
