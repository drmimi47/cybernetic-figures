// Modified 2026-10-26 for kinematic-entourage (see ../README.md): the posture keeps the turns besides the bend.
import * as THREE from "three";
import { LimbShape } from '../shapes/LimbShape.js';
import { Joint } from "./Joint.js";
import { grad, rad } from "../globals.js";


class Knee extends Joint {

	constructor( parentJoint ) {

		super( parentJoint, null, [ 4, 14, 4, -40, 290, 0.65, 0.25, 1.5 ], LimbShape );

		this.minRot = new THREE.Vector3( 0, 0, 0 );
		this.maxRot = new THREE.Vector3( 0, 0, 150 );

		this.name = 'Knee';

	} // Knee.constructor

	get bend() {

		return this.z;

	}

	set bend( angle ) {

		this.z = angle;

	}

	get posture() {

		this.rotation.reorder( 'XYZ' );
		// the bend alone, as upstream, unless the part was turned another way (biological constraints off)
		if ( Math.abs( this.rotation.x ) < 1e-6 && Math.abs( this.rotation.y ) < 1e-6 )
			return [ grad( this.rotation.z ) ];
		return [ grad( this.rotation.z ), grad( this.rotation.x ), grad( this.rotation.y ) ];

	}

	set posture( pos ) {

		this.rotation.set( rad( pos[ 1 ] ?? 0 ), rad( pos[ 2 ] ?? 0 ), rad( pos[ 0 ]), 'XYZ' );

	}

} // Knee




export { Knee };
