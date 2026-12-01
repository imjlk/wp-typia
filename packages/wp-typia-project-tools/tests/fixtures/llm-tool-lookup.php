<?php
define( 'ABSPATH', __DIR__ . '/' );

function add_action( $hook, $callback ) {}
function __( $message, $domain ) { return $message; }
function sanitize_text_field( $value ) { return $value; }
function is_wp_error( $value ) { return $value instanceof WP_Error; }
function rest_authorization_required_code() { return $GLOBALS['logged_in'] ? 403 : 401; }

class WP_Error {
	private $data;

	public function __construct( $data = null ) { $this->data = $data; }
	public function get_error_data() { return $this->data; }
	public function get_error_code() { return 'ability_invalid_permissions'; }
	public function get_error_message() { return 'Permission denied.'; }
}

class WP_REST_Request {
	private $name;
	private $post_id;

	public function __construct( $name, $post_id ) {
		$this->name    = $name;
		$this->post_id = $post_id;
	}

	public function get_body() {
		return json_encode( array( 'name' => $this->name, 'arguments' => array( 'postId' => $this->post_id ) ) );
	}
}

class WP_REST_Response {
	public $data;
	public $status;

	public function __construct( $data, $status ) {
		$this->data   = $data;
		$this->status = $status;
	}
}

class WP_Ability {
	private $name;

	public function __construct( $name ) { $this->name = $name; }
	public function get_name() { return $this->name; }

	public function execute( $arguments ) {
		if ( $arguments['postId'] <= 0 ) {
			return new WP_Error( $arguments['postId'] < 0 ? array( 'status' => 404 ) : null );
		}
		$GLOBALS['executions'][] = $this->name;
		return $arguments['postId'];
	}
}

function wp_has_ability( $name ) { return isset( $GLOBALS['abilities'][ $name ] ); }
function wp_get_ability( $name ) { return $GLOBALS['abilities'][ $name ]; }
function wp_get_abilities() { return array_values( $GLOBALS['abilities'] ); }

require $argv[1];

function dispatch_tool( $name, $post_id = 17 ) {
	$response = my_plugin_review_dispatch_llm_tool( new WP_REST_Request( $name, $post_id ) );
	return array( $response->status, $response->status === 200 ? $response->data : $response->data['code'] );
}

$abilities  = array( 'my-plugin/review-post' => new WP_Ability( 'my-plugin/review-post' ) );
$executions = array();
$logged_in  = true;
$results    = array(
	'short'   => dispatch_tool( 'review-post' ),
	'missing' => dispatch_tool( 'absent-tool' ),
	'denied'  => dispatch_tool( 'review-post', 0 ),
	'custom'  => dispatch_tool( 'review-post', -1 ),
);
$logged_in = false;
$results['anonymous'] = dispatch_tool( 'review-post', 0 );
$logged_in = true;

$abilities['other-plugin/review-post'] = new WP_Ability( 'other-plugin/review-post' );
$results['ambiguous']      = dispatch_tool( 'review-post' );
$results['qualified']      = dispatch_tool( 'my-plugin/review-post' );
$results['wrongNamespace'] = dispatch_tool( 'absent-plugin/review-post' );
$results['executions']     = $executions;
echo json_encode( $results );
