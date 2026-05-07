/** @odoo-module **/

/**
 * QC Table Expand/Collapse Handler
 * Handles expanding/collapsing sample detail rows in QC tables
 * Based on the pattern from a.html example
 */

function attachExpandCollapseHandlers() {
    // Select all cells that act as toggles (the Sampel column in parent rows)
    const toggleCells = document.querySelectorAll('.toggle-cell:not(.qc-toggle-handled)');

    toggleCells.forEach(cell => {
        // Mark as handled to prevent duplicate listeners
        cell.classList.add('qc-toggle-handled');
        
        cell.addEventListener('click', function() {
            // 1. Get the parent row (tr)
            const parentRow = this.parentElement;
            
            // 2. Get the unique ID from the parent row
            const sampleId = parentRow.getAttribute('data-id');
            
            // 3. Find the arrow span within the clicked cell
            const arrowSpan = this.querySelector('.arrow');
            
            // 4. Select all child rows that belong to this ID
            const childRows = document.querySelectorAll(`.child-row[data-member_id="${sampleId}"]`);

            // 5. Check current state based on CSS class
            const isExpanded = arrowSpan.classList.contains('expanded');

            if (isExpanded) {
                // COLLAPSE ACTION
                arrowSpan.classList.remove('expanded');
                arrowSpan.textContent = '▸'; // Right-pointing triangle
                childRows.forEach(row => {
                    row.classList.add('hidden'); // Hide children
                });
            } else {
                // EXPAND ACTION
                arrowSpan.classList.add('expanded');
                arrowSpan.textContent = '▾'; // Down-pointing triangle
                childRows.forEach(row => {
                    row.classList.remove('hidden'); // Show children
                });
            }
        });
    });
    
}

// Initialize on DOM ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachExpandCollapseHandlers);
} else {
    attachExpandCollapseHandlers();
}

// Watch for dynamic content changes (when form loads)
const observer = new MutationObserver((mutations) => {
    attachExpandCollapseHandlers();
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
