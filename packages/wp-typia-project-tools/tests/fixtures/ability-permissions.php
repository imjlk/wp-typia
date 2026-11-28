<?php
define( 'ABSPATH', __DIR__ . '/' );

if ( 'native' === $argv[1] ) {
	class WP_Ability {
		public function get_required_capabilities() {}
	}
}

function add_action( $hook, $callback ) {}

function wp_register_ability( $name, $args ) {
	$GLOBALS['ability_args'] = $args;
}

function current_user_can( $capability ) {
	return in_array( $capability, $GLOBALS['capabilities'], true );
}

class WP_Error {
	public $code;

	public function __construct( $code ) {
		$this->code = $code;
	}
}

function demo_space_review_workflow_can_execute_ability( $input ) {
	$GLOBALS['inputs'][] = $input['contextId'];
	return 42 === $input['contextId'] ? true : new WP_Error( 'blocked' );
}

require $argv[2] . '/inc/abilities/review-workflow.php';
demo_space_review_workflow_register_ability();
$args     = $GLOBALS['ability_args'];
$callback = $args['permission_callback'];
$GLOBALS['inputs'] = array();
$GLOBALS['capabilities'] = array( 'edit_posts' );
// Core owns the static check when required_capabilities is present.
$missing = isset( $args['required_capabilities'] ) ? null : $callback( array( 'contextId' => 42 ) );
$GLOBALS['capabilities'][] = 'publish_posts';
$denied  = $callback( array( 'contextId' => 17 ) );
$allowed = $callback( array( 'contextId' => 42 ) );

echo json_encode( array(
	'required'          => $args['required_capabilities'] ?? null,
	'missingCapability' => $missing,
	'deniedByCallback'  => $denied->code,
	'allowed'           => $allowed,
	'inputs'            => $GLOBALS['inputs'],
) );
