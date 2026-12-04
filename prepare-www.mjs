// Builds ./www : the game files + the libraries copied from node_modules (so the APK works without a CDN)
import fs from 'node:fs'; import path from 'node:path';
const out = 'www';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out + '/libs/addons/utils', { recursive: true });
fs.copyFileSync('index.html', out + '/index.html');
fs.cpSync('css', out + '/css', { recursive: true });
fs.cpSync('js', out + '/js', { recursive: true });
const cp = (a, b) => { if (!fs.existsSync(a)) throw new Error('missing ' + a + ' (run npm install first)'); fs.copyFileSync(a, path.join(out, b)); };
cp('node_modules/three/build/three.module.js', 'libs/three.module.js');
cp('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js', 'libs/addons/utils/BufferGeometryUtils.js');
cp('node_modules/cannon-es/dist/cannon-es.js', 'libs/cannon-es.js');
cp('node_modules/peerjs/dist/peerjs.min.js', 'libs/peerjs.min.js');
console.log('www ready');
