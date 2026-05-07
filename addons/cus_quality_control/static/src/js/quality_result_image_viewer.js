/** @odoo-module **/

/**
 * Quality Control Image Viewer
 * Adds click handlers to QC sample photos in quality_control HTML field
 * Opens images in a lightbox modal (similar to Odoo's attachment viewer)
 */

// Create and inject modal HTML (only once)
function createImageModal() {
    if (document.getElementById('qc-image-modal')) {
        return; // Already exists
    }
    

    const modalHTML = `
        <div id="qc-image-modal" style="display: none; position: fixed; z-index: 99999; left: 0; top: 0; width: 100vw; height: 100vh; background-color: rgba(0,0,0,0.85); align-items: center; justify-content: center; overflow: hidden; -webkit-overflow-scrolling: touch;">
            <div style="position: relative; max-width: 90%; max-height: 90%; display: flex; align-items: center; justify-content: center; padding: 20px;">
                <img id="qc-modal-image" src="" style="max-width: 100%; max-height: 90vh; object-fit: contain; border-radius: 8px; touch-action: pan-x pan-y pinch-zoom;"/>
                <button id="qc-modal-close" style="position: fixed; top: 10px; right: 10px; background: rgba(255,255,255,0.95); border: none; border-radius: 50%; width: 44px; height: 44px; font-size: 28px; cursor: pointer; color: #000; font-weight: bold; box-shadow: 0 2px 12px rgba(0,0,0,0.4); transition: transform 0.2s; z-index: 100000; touch-action: manipulation;">&times;</button>
                <a id="qc-modal-download" href="" download style="position: fixed; bottom: 10px; right: 10px; background: rgba(255,255,255,0.95); border: none; border-radius: 8px; padding: 12px 20px; font-size: 14px; cursor: pointer; color: #000; text-decoration: none; box-shadow: 0 2px 12px rgba(0,0,0,0.4); display: flex; align-items: center; gap: 8px; z-index: 100000; touch-action: manipulation;">
                    <svg width="16" height="16" fill="currentColor" viewBox="0 0 16 16"><path d="M.5 9.9a.5.5 0 0 1 .5.5v2.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2.5a.5.5 0 0 1 1 0v2.5a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-2.5a.5.5 0 0 1 .5-.5z"/><path d="M7.646 11.854a.5.5 0 0 0 .708 0l3-3a.5.5 0 0 0-.708-.708L8.5 10.293V1.5a.5.5 0 0 0-1 0v8.793L5.354 8.146a.5.5 0 1 0-.708.708l3 3z"/></svg>
                    <span>Download</span>
                </a>
                <div id="qc-modal-zoom-controls" style="position: fixed; bottom: 10px; left: 10px; background: rgba(255,255,255,0.95); border-radius: 8px; padding: 8px; display: flex; gap: 8px; box-shadow: 0 2px 12px rgba(0,0,0,0.4); z-index: 100000; touch-action: manipulation;">
                    <button id="qc-zoom-out" style="background: transparent; border: none; cursor: pointer; padding: 8px 12px; font-size: 18px; touch-action: manipulation;">🔍−</button>
                    <button id="qc-zoom-reset" style="background: transparent; border: none; cursor: pointer; padding: 8px 12px; font-size: 14px; touch-action: manipulation;">100%</button>
                    <button id="qc-zoom-in" style="background: transparent; border: none; cursor: pointer; padding: 8px 12px; font-size: 18px; touch-action: manipulation;">🔍+</button>
                </div>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHTML);

    // Attach event listeners
    const modal = document.getElementById('qc-image-modal');
    const closeBtn = document.getElementById('qc-modal-close');
    const modalImage = document.getElementById('qc-modal-image');
    const zoomIn = document.getElementById('qc-zoom-in');
    const zoomOut = document.getElementById('qc-zoom-out');
    const zoomReset = document.getElementById('qc-zoom-reset');

    let currentZoom = 1;

    // Close on backdrop click/touch
    const handleBackdropClose = (e) => {
        if (e.target === modal) {
            e.preventDefault();
            e.stopPropagation();
            closeModal();
        }
    };
    modal.addEventListener('click', handleBackdropClose);
    modal.addEventListener('touchend', handleBackdropClose);

    // Close button (both click and touch)
    const handleClose = (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
    };
    closeBtn.addEventListener('click', handleClose);
    closeBtn.addEventListener('touchend', handleClose);

    // Close on ESC key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.style.display === 'flex') {
            closeModal();
        }
    });

    // Zoom controls (both click and touch)
    const handleZoomIn = (e) => {
        e.preventDefault();
        e.stopPropagation();
        currentZoom = Math.min(currentZoom + 0.25, 3);
        applyZoom();
    };
    zoomIn.addEventListener('click', handleZoomIn);
    zoomIn.addEventListener('touchend', handleZoomIn);

    const handleZoomOut = (e) => {
        e.preventDefault();
        e.stopPropagation();
        currentZoom = Math.max(currentZoom - 0.25, 0.5);
        applyZoom();
    };
    zoomOut.addEventListener('click', handleZoomOut);
    zoomOut.addEventListener('touchend', handleZoomOut);

    const handleZoomReset = (e) => {
        e.preventDefault();
        e.stopPropagation();
        currentZoom = 1;
        applyZoom();
    };
    zoomReset.addEventListener('click', handleZoomReset);
    zoomReset.addEventListener('touchend', handleZoomReset);

    function applyZoom() {
        modalImage.style.transform = `scale(${currentZoom})`;
        zoomReset.textContent = Math.round(currentZoom * 100) + '%';
    }

    function closeModal() {
        modal.style.display = 'none';
        currentZoom = 1;
        applyZoom();
    }
    
}

// Global function to open image
window.openQCImage = function(src, event) {
    
    if (event) {
        event.stopPropagation();
        event.preventDefault();
    }
    
    createImageModal();
    
    const modal = document.getElementById('qc-image-modal');
    const modalImg = document.getElementById('qc-modal-image');
    const downloadLink = document.getElementById('qc-modal-download');
    
    
    if (modal && modalImg) {
        modalImg.src = src;
        modalImg.style.transform = 'scale(1)';
        downloadLink.href = src;
        modal.style.display = 'flex';
        
        // Force layout reflow (important for mobile)
        modal.offsetHeight;
        
    } else {
        console.error('❌ Modal elements not found!');
    }
};

// Auto-attach handlers when DOM changes (for dynamic content)
function attachImageClickHandlers() {
    const qualityControlFields = document.querySelectorAll('div[name="cus_quality_control"]');
    
    qualityControlFields.forEach(field => {
        const images = field.querySelectorAll('img.qc-sample-photo:not(.qc-handled)');
        
        images.forEach(img => {
            img.classList.add('qc-handled');
            
            // Handler function
            const handleImageClick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const src = img.src;
                window.openQCImage(src, e);
            };
            
            // Add both click and touch events for mobile compatibility
            img.addEventListener('click', handleImageClick);
            img.addEventListener('touchend', handleImageClick);
            
            // Also ensure onclick attribute works
            img.setAttribute('onclick', `window.openQCImage('${img.src}', event); return false;`);
            
            // Make it obvious it's clickable
            img.style.cursor = 'pointer';
            img.style.webkitTapHighlightColor = 'rgba(0,0,0,0.1)';
        });
    });
    
}

// Initialize on DOM ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachImageClickHandlers);
} else {
    attachImageClickHandlers();
}

// Watch for dynamic content changes (when form loads)
const observer = new MutationObserver((mutations) => {
    attachImageClickHandlers();
});

// Start observing when document is ready
if (document.body) {
    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
} else {
    document.addEventListener('DOMContentLoaded', () => {
        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
    });
}
