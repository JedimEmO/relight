//! Bakes every texture the game loads. Usage: `bake-textures <out-dir> [name...]`;
//! names (`ocean`, `hull`, `clouds`, ...) limit the run to those textures.
//!
//! Planets write two maps each: `<name>_color.jpg` (sRGB albedo) and
//! `<name>_data.jpg` (linear: R height, G glow mask, B liquid mask). The planet
//! shader projects them triplanar, so a tileable square wraps a sphere with no
//! pole to pinch.

use std::{collections::BTreeMap, fs::File, io::BufWriter, path::Path};

use ashlar_material::{
    Input, MaterialGraph, MaterialGraphBuilder, MaterialGraphLibrary, MathOp, ParamValue,
    PbrOutput,
    bake::{self, BakeRequest, Planes},
    nodes::{Clamp, Colorize, Levels, Math, Mix, Noise, Voronoi, VoronoiOutput, Warp},
    stdlib,
};
use image::{ExtendedColorType, ImageEncoder, codecs::jpeg::JpegEncoder};

type Stops = Vec<(f32, [f32; 3])>;

/// sRGB hex to the linear colour graphs work in.
fn hex(rgb: u32) -> [f32; 3] {
    [16, 8, 0].map(|shift| {
        let c = ((rgb >> shift) & 0xff) as f32 / 255.0;
        if c <= 0.040_45 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
    })
}

fn stops(list: &[(f32, u32)]) -> Stops {
    list.iter().map(|&(at, rgb)| (at, hex(rgb))).collect()
}

fn m(op: MathOp, a: impl Into<Input>, b: impl Into<Input>) -> Math {
    Math::new(op, a, b)
}

struct Planet {
    name: &'static str,
    seed: u32,
    /// Lattice of the largest landmasses.
    scale: u32,
    warp: f32,
    /// Colour by height, 0 deep to 1 peak.
    ramp: Stops,
    /// Height below this is liquid.
    sea: f32,
    craters: f32,
    /// Glowing cracks along a warped cell boundary.
    fissures: f32,
    /// Clustered settlement lights on dry ground.
    cities: f32,
}

/// Warped fractal terrain, cratered and cracked, coloured by its own height.
fn planet(p: &Planet) -> MaterialGraph {
    use MathOp::{Add, Max, Mul, Step, Sub};
    let s = p.seed;
    let g: MaterialGraphBuilder = MaterialGraph::builder(format!("relight:{}", p.name))
        .node("drift", Noise::perlin().period(p.scale).octaves(4).seed(s + 40))
        .node("land_raw", Noise::perlin().period(p.scale).octaves(8).persistence(0.55).seed(s))
        .node("land_warp", Warp::new("land_raw", "drift").amount(p.warp))
        .node("land", Levels::new("land_warp").in_range(0.26, 0.74))
        .node("ridge_raw", Noise::perlin().period(p.scale * 2).octaves(6).seed(s + 80))
        .node("ridge_fold", Math::unary(MathOp::Abs, m(Sub, "ridge_raw", 0.5)))
        .node("ridge", Levels::new("ridge_fold").in_range(0.16, 0.0))
        // Two crater populations: a bowl with a raised rim round it.
        .node("pit_big", Voronoi::new().period(8).seed(s + 7))
        .node("bowl_big", Levels::new("pit_big").in_range(0.30, 0.10))
        .node("rim_big", m(Mul, Levels::new("pit_big").in_range(0.42, 0.31), Levels::new("pit_big").in_range(0.24, 0.31)))
        .node("pit_small", Voronoi::new().period(32).seed(s + 9))
        .node("bowl_small", Levels::new("pit_small").in_range(0.34, 0.12))
        // Each cell's identity decides how fresh its crater is, down to none.
        .node("age_big", Levels::new(Voronoi::new().period(8).seed(s + 7).output(VoronoiOutput::Cell)).in_range(0.35, 1.0))
        .node("age_small", Levels::new(Voronoi::new().period(32).seed(s + 9).output(VoronoiOutput::Cell)).in_range(0.5, 1.0))
        .node("dent_big", m(Mul, "age_big", m(Sub, m(Mul, "rim_big", 0.6), m(Mul, "bowl_big", 0.7))))
        .node("craters", m(Sub, "dent_big", m(Mul, "age_small", m(Mul, "bowl_small", 0.35))))
        .node("cratered", m(Add, "land", m(Mul, "craters", p.craters)))
        .node("relief", Clamp::new(m(Add, m(Mul, "cratered", 0.82), m(Mul, "ridge", m(Mul, "land", 0.2)))))
        .node("crack_edge", Voronoi::new().period(8).seed(s + 21).output(VoronoiOutput::Edge))
        .node("crack_fine", Voronoi::new().period(16).seed(s + 22).output(VoronoiOutput::Edge))
        .node("crack_big", Levels::new(Warp::new("crack_edge", "drift").amount(0.28)).in_range(0.09, 0.0).gamma(1.6))
        .node("crack_small", Levels::new(Warp::new("crack_fine", "drift").amount(0.2)).in_range(0.07, 0.0).gamma(1.8))
        .node("cracks", m(Mul, m(Max, "crack_big", m(Mul, "crack_small", 0.55)), Levels::new("land").in_range(0.85, 0.35)))
        .node("dry", m(Step, "relief", p.sea + 0.015))
        .node("town_zone", Levels::new(Noise::perlin().period(p.scale * 2).octaves(3).seed(s + 60)).in_range(0.52, 0.68))
        .node("town_dots", Levels::new(Voronoi::new().period(128).seed(s + 61)).in_range(0.34, 0.08))
        .node("towns", m(Mul, "town_dots", m(Mul, "town_zone", "dry")))
        .node("glow", Clamp::new(m(Add, m(Mul, "cracks", p.fissures), m(Mul, "towns", p.cities))))
        .node("liquid", m(Sub, 1.0, m(Step, "relief", p.sea)))
        .node("grain", Noise::perlin().period(64).octaves(4).seed(s + 90))
        .node("ramped", Colorize::new(m(Add, "relief", m(Mul, m(Sub, "grain", 0.5), 0.10))).gradient(p.ramp.clone()))
        .node("surface", Mix::new("ramped", m(Mul, "ramped", 0.25), m(Mul, "cracks", p.fissures * 0.8)))
        .node("height", m(Max, "relief", p.sea));
    g.output(
        PbrOutput::new()
            .base_color("surface")
            .height("height")
            .normal_strength(0.02)
            // Mask channels, not a PBR reading: see the module comment.
            .roughness("liquid")
            .metallic("glow"),
    )
    .into_graph()
}

/// Latitude bands stirred by storms. Projected by latitude, not triplanar.
fn gas_giant(name: &str, seed: u32, ramp: Stops) -> MaterialGraph {
    use MathOp::{Add, Mul, Sub};
    MaterialGraph::builder(format!("relight:{name}"))
        .node("stir", Noise::perlin().periods(4, 16).octaves(6).persistence(0.6).seed(seed))
        .node("curl", Noise::perlin().periods(8, 32).octaves(5).seed(seed + 3))
        .node("bands_raw", Noise::perlin().periods(1, 8).octaves(3).persistence(0.6).seed(seed + 1))
        .node("bands_a", Warp::new("bands_raw", m(Sub, "stir", 0.5)).amount(0.075))
        .node("bands", Warp::new("bands_a", m(Sub, "curl", 0.5)).amount(0.03))
        .node("wisps", Warp::new("curl", "stir").amount(0.2))
        .node("tone", Clamp::new(m(Add, Levels::new("bands").in_range(0.27, 0.73), m(Mul, m(Sub, "wisps", 0.5), 0.28))))
        .node("color", Colorize::new("tone").gradient(ramp))
        .output(
            PbrOutput::new()
                .base_color("color")
                .height(m(Mul, "tone", 0.3))
                .normal_strength(0.01)
                .roughness(0.0)
                .metallic(0.0),
        )
        .into_graph()
}

/// Asteroid stone, neutral grey so an instance colour can make it ore or ice.
fn rock() -> MaterialGraph {
    use MathOp::{Add, Mul};
    MaterialGraph::builder("relight:rock")
        .node("body", Noise::perlin().period(4).octaves(7).persistence(0.6).seed(5))
        .node("chips", Voronoi::new().period(16).seed(8).output(VoronoiOutput::Edge))
        .node("pits", Levels::new(Voronoi::new().period(16).seed(9)).in_range(0.0, 0.4))
        .node("height", Clamp::new(m(Mul, m(Add, m(Mul, "body", 0.8), m(Mul, "chips", 0.35)), "pits")))
        .node("color", Colorize::new("height").gradient(stops(&[(0.0, 0x3a3634), (0.45, 0x8d8580), (0.8, 0xd6cec6)])))
        .output(PbrOutput::new().base_color("color").height("height").normal_strength(0.09).roughness(0.92).metallic(0.0))
        .into_graph()
}

/// Three independent cloud fields in one image, for the nebula shader to fold.
fn clouds() -> MaterialGraph {
    MaterialGraph::builder("relight:clouds")
        .node("a", Noise::perlin().period(2).octaves(8).persistence(0.55).seed(101))
        .node("b", Noise::perlin().period(4).octaves(7).persistence(0.55).seed(202))
        .node("c", Noise::perlin().period(8).octaves(6).persistence(0.6).seed(303))
        .output(PbrOutput::new().base_color([0.5, 0.5, 0.5]).occlusion("a").roughness("b").metallic("c"))
        .into_graph()
}

fn rasterise(library: &MaterialGraphLibrary, graph: &MaterialGraph, params: &BTreeMap<String, ParamValue>, resolution: u32) -> Planes {
    let request = BakeRequest { graph, library, params, resolution, mips: false, threads: None };
    bake::rasterise(&request).unwrap_or_else(|error| panic!("{}: {error}", graph.id)).0
}

fn byte(value: f32) -> u8 {
    (value.clamp(0.0, 1.0) * 255.0 + 0.5) as u8
}

fn write_jpeg(path: &Path, size: u32, quality: u8, texel: impl Fn(usize) -> [f32; 3]) {
    let pixels: Vec<u8> = (0..(size * size) as usize).flat_map(|i| texel(i).map(byte)).collect();
    let file = BufWriter::new(File::create(path).expect("create output"));
    JpegEncoder::new_with_quality(file, quality)
        .write_image(&pixels, size, size, ExtendedColorType::Rgb8)
        .expect("encode jpeg");
    println!("{} ({} KiB)", path.display(), std::fs::metadata(path).unwrap().len() / 1024);
}

fn srgb(c: [f32; 3]) -> [f32; 3] {
    c.map(|v| bake::linear_to_srgb(v.clamp(0.0, 1.0)))
}

fn main() {
    let out = std::env::args().nth(1).expect("usage: bake-textures <out-dir>");
    let out = Path::new(&out);
    std::fs::create_dir_all(out).expect("create output directory");
    let only: Vec<String> = std::env::args().skip(2).collect();
    let wanted = |name: &str| only.is_empty() || only.iter().any(|o| o == name);
    let library = stdlib::graphs();
    let none = BTreeMap::new();

    let planets = [
        Planet {
            name: "ember", seed: 11, scale: 4, warp: 0.35, sea: 0.0, craters: 0.25, fissures: 1.0, cities: 0.5,
            ramp: stops(&[(0.0, 0x120c10), (0.35, 0x2b1c20), (0.6, 0x57362f), (0.85, 0x94604a), (1.0, 0xc99a7a)]),
        },
        Planet {
            name: "slag", seed: 23, scale: 4, warp: 0.5, sea: 0.0, craters: 0.6, fissures: 0.0, cities: 0.7,
            ramp: stops(&[(0.0, 0x3d1d1a), (0.3, 0x7a3a26), (0.55, 0xb5683a), (0.75, 0xd79c62), (1.0, 0xf0d3a4)]),
        },
        Planet {
            name: "ocean", seed: 37, scale: 4, warp: 0.3, sea: 0.52, craters: 0.0, fissures: 0.0, cities: 1.0,
            ramp: stops(&[(0.0, 0x041a33), (0.40, 0x0a3c5e), (0.51, 0x1f7f8c), (0.54, 0xb9a878), (0.62, 0x4d7350), (0.78, 0x3b5746), (0.92, 0x8f9088), (1.0, 0xf2f5f4)]),
        },
        Planet {
            name: "frost", seed: 53, scale: 4, warp: 0.4, sea: 0.0, craters: 0.35, fissures: 0.0, cities: 0.6,
            ramp: stops(&[(0.0, 0x2a5578), (0.25, 0x5f93b0), (0.45, 0xa5c8d6), (0.7, 0xdcebf0), (1.0, 0xffffff)]),
        },
        Planet {
            name: "barren", seed: 71, scale: 4, warp: 0.25, sea: 0.0, craters: 1.0, fissures: 0.0, cities: 0.0,
            ramp: stops(&[(0.0, 0x2e2b33), (0.35, 0x565059), (0.6, 0x857c80), (0.85, 0xb5aaa4), (1.0, 0xded4c8)]),
        },
        Planet {
            name: "shallows", seed: 97, scale: 4, warp: 0.6, sea: 0.60, craters: 0.0, fissures: 0.0, cities: 0.0,
            ramp: stops(&[(0.0, 0x0c3b46), (0.35, 0x15727a), (0.50, 0x35b5a7), (0.59, 0x9be3c6), (0.63, 0xe9d9ae), (0.8, 0xb98f7a), (1.0, 0x7a5a63)]),
        },
        Planet {
            name: "hollow", seed: 131, scale: 4, warp: 0.2, sea: 0.0, craters: 0.0, fissures: 1.0, cities: 0.0,
            ramp: stops(&[(0.0, 0x17131f), (0.4, 0x2d2639), (0.7, 0x4a4058), (1.0, 0x7c6f8c)]),
        },
        Planet {
            name: "dune", seed: 163, scale: 4, warp: 0.75, sea: 0.0, craters: 0.15, fissures: 0.0, cities: 0.6,
            ramp: stops(&[(0.0, 0x5c3a24), (0.3, 0x9c6a3a), (0.5, 0xc99a58), (0.7, 0xe3c388), (0.9, 0xf3e2b8), (1.0, 0xfdf5dc)]),
        },
        Planet {
            name: "jungle", seed: 181, scale: 4, warp: 0.55, sea: 0.40, craters: 0.0, fissures: 0.0, cities: 0.9,
            ramp: stops(&[(0.0, 0x06202a), (0.3, 0x0e4a4c), (0.39, 0x2f8a72), (0.42, 0x6f8a3e), (0.55, 0x2f5f2c), (0.72, 0x1f4a2a), (0.88, 0x6a7a45), (1.0, 0xc8c08a)]),
        },
        Planet {
            name: "toxic", seed: 199, scale: 4, warp: 0.65, sea: 0.44, craters: 0.1, fissures: 0.15, cities: 0.2,
            ramp: stops(&[(0.0, 0x1d3a12), (0.3, 0x5a8a1a), (0.43, 0xb8cf3a), (0.46, 0x5b4a4e), (0.65, 0x3f3440), (0.85, 0x6d5a66), (1.0, 0xa79a94)]),
        },
        Planet {
            name: "crystal", seed: 227, scale: 4, warp: 0.15, sea: 0.0, craters: 0.0, fissures: 0.75, cities: 0.3,
            ramp: stops(&[(0.0, 0x2a1038), (0.3, 0x5a2c78), (0.5, 0x9a5cb4), (0.7, 0xd49ae0), (0.9, 0xf3d4f6), (1.0, 0xffffff)]),
        },
    ];
    for p in planets.iter().filter(|p| wanted(p.name)) {
        let planes = rasterise(&library, &planet(p), &none, 2048);
        write_planet(out, p.name, &planes);
    }
    if wanted("giant") {
        let giant = gas_giant("giant", 151, stops(&[
            (0.0, 0x5a3550), (0.22, 0x9a5a63), (0.42, 0xd99a7c), (0.58, 0xf0cfa4), (0.75, 0xc9a5b4), (1.0, 0xf7ecdf),
        ]));
        write_planet(out, "giant", &rasterise(&library, &giant, &none, 2048));
    }
    if wanted("bluegiant") {
        let giant = gas_giant("bluegiant", 173, stops(&[
            (0.0, 0x16275e), (0.25, 0x2f58a8), (0.45, 0x6f9fd8), (0.6, 0xb5d3ee), (0.78, 0x5a7cc4), (1.0, 0xe6f1fb),
        ]));
        write_planet(out, "bluegiant", &rasterise(&library, &giant, &none, 2048));
    }
    if wanted("hull") {
        // Pale paint, so vertex colours can livery it.
        let hull = library.get("library:hull-plating").expect("ashlar ships hull plating");
        let params = BTreeMap::from([
            ("color".to_owned(), ParamValue::Color([0.72, 0.72, 0.74])),
            ("wear".to_owned(), ParamValue::Float(0.5)),
        ]);
        write_pbr(out, "hull", &rasterise(&library, hull, &params, 1024));
    }
    if wanted("rock") {
        write_pbr(out, "rock", &rasterise(&library, &rock(), &none, 1024));
    }
    if wanted("clouds") {
        let cloud = rasterise(&library, &clouds(), &none, 1024);
        write_jpeg(&out.join("clouds.jpg"), 1024, 92, |i| [cloud.occlusion[i], cloud.roughness[i], cloud.metallic[i]]);
    }
}

fn write_planet(out: &Path, name: &str, planes: &Planes) {
    let height = planes.height.as_ref().expect("planets bind a height");
    let size = planes.resolution;
    write_jpeg(&out.join(format!("{name}_color.jpg")), size, 86, |i| srgb(planes.base_color[i]));
    write_jpeg(&out.join(format!("{name}_data.jpg")), size, 88, |i| [height[i], planes.metallic[i], planes.roughness[i]]);
}

fn write_pbr(out: &Path, name: &str, planes: &Planes) {
    let size = planes.resolution;
    write_jpeg(&out.join(format!("{name}_color.jpg")), size, 88, |i| srgb(planes.base_color[i]));
    // Ashlar's green follows image rows; three.js expects it to point up them.
    write_jpeg(&out.join(format!("{name}_normal.jpg")), size, 92, |i| {
        let [x, y, z] = planes.normal[i];
        [x * 0.5 + 0.5, -y * 0.5 + 0.5, z * 0.5 + 0.5]
    });
    write_jpeg(&out.join(format!("{name}_orm.jpg")), size, 90, |i| {
        [planes.occlusion[i], planes.roughness[i], planes.metallic[i]]
    });
}
