// Deliberate violations and negative controls for the recommended preset.
export function selectCards( cards ) {
	cards.map( ( card ) => {
		if ( card.active ) {
			return card.title;
		}
	} );
	cards.filter( function visible( card ) {
		if ( ! card.visible ) {
			return;
		}
		return card.enabled;
	} );
	cards.reduce( ( total, card ) => {
		total.push( card.title );
	}, [] );
	cards[ 'find' ]( () => {} );
	cards?.some( () => {} );
	cards.map( () => {
		const nested = () => {
			return true;
		};
		nested();
	} );
	cards.map( ( card ) => {
		switch ( card.view ) {
			case 'summary':
				return card.title;
			default:
				break;
		}
	} );
	Array.from( cards, () => {} );
	Uint8Array.from( cards, () => {} );
	Array.fromAsync( cards, async () => {} );
	cards.every( ( card ) => {
		if ( ! card.visible ) {
			return;
		}
	} );

	cards.forEach( ( card ) => {
		card.render();
	} );
	cards.forEach( ( card ) => card.enabled );
	cards.map( async () => {} );
	cards.map( function* () {} );
	cards.filter( ( card ) => card.visible );
	cards.reduceRight( ( acc ) => acc, () => {} );
	cards.find( ( card ) => {
		if ( card.active ) {
			return true;
		}
		throw new Error( 'Disabled' );
	} );
	cards.map( ( card ) => {
		try {
			return card.title;
		} catch {
			return '';
		}
	} );
	cards.map( ( card ) => {
		switch ( card.view ) {
			case 'summary':
				return card.title;
			default:
				return card.content;
		}
	} );
	cards.map( () => {
		throw new Error( 'stop' );
	} );
	cards.each( () => {} );
	Object.from( cards, () => {} );
}
