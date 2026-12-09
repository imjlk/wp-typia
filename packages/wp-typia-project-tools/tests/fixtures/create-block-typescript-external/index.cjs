// An external template written for @wordpress/create-block 5.3 and later.
// It reuses the create-block block templates, which name files with
// `{{jsExt}}` and `{{jsxExt}}`, and ships no block.json file.
module.exports = {
	blockTemplatesPath: 'block-templates',
	defaultValues: {
		typescript: false,
		dashicon: 'smiley',
		attributes: {
			message: {
				type: 'string',
				default: 'Hello',
			},
		},
		supports: {
			html: false,
		},
		viewScript: 'file:./view.js',
		example: {},
		folderName: './src/$slug',
	},
	variants: {
		static: {},
		dynamic: {
			render: 'file:./render.php',
		},
	},
};
