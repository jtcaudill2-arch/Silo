/** A port nobody is using, so two runs on one machine never test each other's copy. */
import { createServer } from 'node:net';

export const freePort = () => new Promise((done, fail) => {
  const s = createServer().once('error', fail);
  s.listen(0, () => {
    const { port } = s.address();
    s.close(() => done(port));
  });
});
