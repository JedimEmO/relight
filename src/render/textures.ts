import * as THREE from 'three';

const loader = new THREE.TextureLoader();

function load(name: string, srgb: boolean): THREE.Texture {
  const t = loader.load(`./textures/${name}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

/** Outside three's own manager, so a planet found mid-game does not count as start-up. */
const later = new THREE.ImageBitmapLoader(new THREE.LoadingManager()).setOptions({ imageOrientation: 'flipY' });
const streamed = new Map<string, THREE.Texture>();

/** A planet map, fetched when first asked for and decoded off the main thread. Grey until it lands. */
export function stream(name: string, srgb: boolean): THREE.Texture {
  let t = streamed.get(name);
  if (!t) {
    const blank = new THREE.DataTexture(new Uint8Array(srgb ? [70, 64, 84, 255] : [110, 0, 0, 255]), 1, 1);
    blank.needsUpdate = true;
    t = blank;
    streamed.set(name, t);
    later.load(`./textures/${name}.jpg`, (image) => {
      const full = new THREE.Texture(image);
      full.wrapS = full.wrapT = THREE.RepeatWrapping;
      full.flipY = false;
      full.anisotropy = 8;
      full.generateMipmaps = true;
      full.minFilter = THREE.LinearMipmapLinearFilter;
      full.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      full.needsUpdate = true;
      streamed.set(name, full);
    }, undefined, () => console.error(`Could not load ${name}`));
  }
  return t;
}

export const clouds = load('clouds', false);

/** A lit surface from one of ashlar's PBR sets, tinted by vertex and instance colour. */
export function surface(name: string, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const orm = load(`${name}_orm`, false);
  return new THREE.MeshStandardMaterial({
    map: load(`${name}_color`, true),
    normalMap: load(`${name}_normal`, false),
    roughnessMap: orm,
    metalnessMap: orm,
    roughness: 1,
    metalness: 1,
    vertexColors: true,
    ...options,
  });
}

export const loaded = new Promise<void>((done) => {
  THREE.DefaultLoadingManager.onLoad = () => done();
  THREE.DefaultLoadingManager.onError = (url) => {
    console.error(`Could not load ${url}`);
    done();
  };
});

/** Direction from anything towards the light. Shared by every shader. */
export const SUN = new THREE.Vector3(-0.72, 0.5, 0.3).normalize();
