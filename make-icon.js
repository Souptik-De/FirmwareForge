const sharp = require('sharp');
const pngToIco = require('png-to-ico');
const fs = require('fs');

(async () => {
    try {
        console.log('Converting SVG to PNG...');
        await sharp('src/gear-svgrepo-com.svg')
            .resize(256, 256)
            .png()
            .toFile('src/icon.png');
        
        console.log('Converting PNG to ICO...');
        const buf = await pngToIco('src/icon.png');
        fs.writeFileSync('src/icon.ico', buf);
        
        console.log('Icon generation complete!');
    } catch (err) {
        console.error('Error generating icons:', err);
    }
})();
