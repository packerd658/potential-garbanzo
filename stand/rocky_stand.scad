// Rocky desk stand for a Samsung Galaxy S8+ (landscape)
// ------------------------------------------------------
// A low-poly, five-sided boulder (Rocky's carapace) on five stubby legs with
// three-toed feet. The phone sits on top as his face.
//
//  * Both short ends of the phone overhang the cradle, so the USB-C cable,
//    speaker and microphone are free whichever way you turn the phone.
//  * The phone rests on two pads near its ends; the channel between them keeps
//    the volume/Bixby/power buttons on the long edge from being pressed.
//  * Vented back plate (pointed slots, no bridging); "ROCKY" engraved on the lip.
//  * Every overhang is 45 degrees or less: no supports, no floating cantilevers.
//  * Flat bottom, prints without supports (PETG recommended: phones get warm).
//
// Change the parameters below (or in OpenSCAD's Customizer) for a case or
// a different phone, then F6 render and export STL.

/* [Phone] */
phone_w = 159.5;   // long side (S8+: 159.5)
phone_h = 73.4;    // short side (S8+: 73.4)
phone_t = 8.1;     // thickness (S8+: 8.1)
case_t  = 0;       // extra thickness per side if you use a case (e.g. 1.5)
fit_tol = 0.8;     // clearance in the slot

/* [Cradle] */
tilt        = 22;   // degrees leaned back from vertical
cradle_len  = 132;  // shorter than the phone so both ends stick out
lip_h       = 6;    // front lip height (covers this much of the screen edge)
back_h      = 52;   // back plate height above the ledge
plate_t     = 4;
floor_t     = 5;
pad_len     = 16;   // support pads at each end of the ledge
groove_d    = 2.5;  // button-relief channel depth between the pads

/* [Rock body] */
body_w  = 148;     // width of the boulder
body_d  = 92;      // depth of the boulder
body_h  = 24;      // height of the boulder
rock_seed = 7;     // change for a differently shaped rock
name_text = "ROCKY";

/* [Hidden] */
$fn = 36;
slot = phone_t + 2 * case_t + fit_tol;
cradle_d = 3 + slot + plate_t;      // lip + slot + back plate

// ---------- helpers ----------
rnd = rands(-1, 1, 200, rock_seed);
function j(i, amt) = rnd[i % 200] * amt;

// pentagon with a flat front edge (front = -Y)
function pent(i, sx, sy, z, jit, k) =
    let(a = -126 + i * 72)
    [cos(a) * sx / 2 * 1.06 + j(k, jit), sin(a) * sy / 2 * 1.10 + j(k + 1, jit) - 4, z];

// ---------- the boulder ----------
module boulder() {
    pts = concat(
        [for (i = [0:4]) pent(i, body_w * 0.94, body_d * 0.94, 0, 0, i * 2)],          // footprint
        [for (i = [0:4]) pent(i + 0.5, body_w * 0.97, body_d * 0.95, 0, 0, 10 + i * 2)], // footprint mids
        [for (i = [0:4]) pent(i, body_w, body_d, body_h * 0.45, 4, 30 + i * 2)],        // widest ring
        [for (i = [0:4]) pent(i + 0.5, body_w * 0.95, body_d * 0.95, body_h * 0.55, 4, 50 + i * 2)],
        [for (i = [0:4]) pent(i, body_w * 0.78, body_d * 0.74, body_h, 3, 70 + i * 2)], // top ring
        [for (i = [0:4]) pent(i + 0.5, body_w * 0.72, body_d * 0.70, body_h + j(90 + i, 1.5), 2, 80 + i * 2)]
    );
    hull() for (p = pts) translate(p) cube(0.5, center = true);
}

// flat top area the cradle stands on
top_z = body_h - 0.5;
cradle_y = -body_d * 0.30;    // front of the ledge

// ---------- one stubby leg with a three-toed foot ----------
module leg(a) {
    r0 = 0.5 * min(body_w, body_d) * 0.82;
    ex = cos(a); ey = sin(a);
    sx = body_w / min(body_w, body_d); sy = body_d / min(body_w, body_d);
    start = [ex * r0 * sx * 0.80, ey * r0 * sy * 0.80 - 4, 9];
    foot  = [ex * r0 * sx * 1.02 + ex * 10, ey * r0 * sy * 1.02 + ey * 10 - 4, 3];
    intersection() {
        union() {
            hull() { translate(start) sphere(r = 8); translate(foot) sphere(r = 5); }
            for (t = [-38, 0, 38]) {
                b = a + t;
                hull() {
                    translate(foot) sphere(r = 3.2);
                    translate(foot + [cos(b) * 9, sin(b) * 9, -1]) sphere(r = 2.2);
                }
            }
        }
        translate([-500, -500, 0]) cube(1000);   // flat bottom
    }
}

// ---------- the cradle (built upright, then leaned back) ----------
module cradle_shape() {
    difference() {
        union() {
            // ledge floor
            translate([-cradle_len / 2, 0, 0]) cube([cradle_len, cradle_d, floor_t]);
            // front lip
            translate([-cradle_len / 2, 0, 0]) cube([cradle_len, 3, floor_t + lip_h]);
            // back plate
            translate([-cradle_len / 2, 3 + slot, 0]) cube([cradle_len, plate_t, floor_t + back_h]);
        }
        // button-relief channel between the two end pads
        translate([-cradle_len / 2 + pad_len, 3 - 0.01, floor_t - groove_d])
            cube([cradle_len - 2 * pad_len, slot + 0.02, groove_d + 1]);
        // vents through the back plate: tall slots with pointed 45-degree tops,
        // so they print without any bridging (skip the rib positions)
        for (xc = [-58 : 8 : 58])
            if (abs(abs(xc) - 33.5) > 6)
                translate([xc, 3 + slot + plate_t + 1, floor_t + 10])
                    rotate([90, 0, 0])
                        linear_extrude(height = plate_t + 2)
                            polygon([[-2.4, 0], [2.4, 0], [2.4, 30], [0, 32.4], [-2.4, 30]]);
        // soften the top corners of the back plate
        for (s = [-1, 1])
            translate([s * cradle_len / 2, 3 + slot - 1, floor_t + back_h])
                rotate([-90, 0, 0]) cylinder(r = 10, h = plate_t + 2);
    }
}

module cradle() {
    translate([0, cradle_y, top_z]) rotate([-tilt, 0, 0]) cradle_shape();
}

// solid wedge that joins the leaned-back cradle to the boulder.
// Its sides slope in at 45 degrees down into the rock, so the cradle ends
// (which stick out past the top of the boulder) never print over thin air.
neck_drop = 15;
module cradle_neck() {
    hull() {
        translate([0, cradle_y, top_z]) rotate([-tilt, 0, 0])
            translate([-cradle_len / 2, 0, 0]) cube([cradle_len, cradle_d, 0.5]);
        translate([-cradle_len / 2 + neck_drop, cradle_y + 2, top_z - neck_drop])
            cube([cradle_len - 2 * neck_drop, cradle_d + 8, 1]);
    }
}

// two ribs holding up the back plate
module ribs() {
    for (x = [-33.5, 33.5]) hull() {
        translate([0, cradle_y, top_z]) rotate([-tilt, 0, 0])
            translate([x - 3, 3 + slot + plate_t - 0.5, 0]) cube([6, 0.5, floor_t + back_h * 0.62]);
        translate([x - 3, cradle_y + cradle_d, top_z - 6]) cube([6, 26, 1]);
    }
}

// ---------- assembly ----------
difference() {
    union() {
        boulder();
        for (i = [0:4]) leg(-126 + i * 72);
        cradle_neck();
        cradle();
        ribs();
    }
    // name engraved into the flat front of the cradle lip
    translate([0, cradle_y, top_z]) rotate([-tilt, 0, 0])
        translate([0, 0.9, (floor_t + lip_h) / 2]) rotate([90, 0, 0])
            linear_extrude(height = 5)
                text(name_text, size = 6.5, halign = "center", valign = "center",
                     font = "Liberation Sans:style=Bold", spacing = 1.25);
    // flat bottom
    translate([-500, -500, -100]) cube([1000, 1000, 100]);
}
