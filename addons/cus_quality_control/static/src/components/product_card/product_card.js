/** @odoo-module **/

import { Component } from "@odoo/owl";
import { SampleCard } from "../sample_card/sample_card";
import { SampleTableRow } from "../sample_table_row/sample_table_row";

export class ProductCard extends Component {
    static template = "cus_quality_control.ProductCard";
    static components = { SampleCard, SampleTableRow };
    
    static props = {
        product: { type: Object },
        productData: { type: Object },
        layoutMode: { type: String, optional: true },  // 'mobile' | 'desktop'
        // Sample callbacks
        onAddSample: { type: Function },
        onRemoveSample: { type: Function },
        onMeasurementChange: { type: Function },
        onAddMeasurementValue: { type: Function },
        onRemoveMeasurementValue: { type: Function },
        onNoteChange: { type: Function },
        onFilesAdd: { type: Function, optional: true },
        onFileRemove: { type: Function, optional: true },
        onExistingPhotoRemove: { type: Function, optional: true },
        // Acceptance callbacks
        onAcceptAll: { type: Function },
        onRejectClick: { type: Function },
        onCancelAcceptance: { type: Function },
    };
    
    // ============================================================
    // GETTERS
    // ============================================================
    
    get minSamples() {
        return this.props.product.min_samples || 1;
    }
    
    get maxSamples() {
        // Maximum samples = product quantity (kuantitas resi)
        return Math.floor(this.props.product.qty || 1);
    }
    
    get currentSampleCount() {
        return this.props.productData?.samples?.length || 0;
    }
    
    get canRemoveSample() {
        return this.currentSampleCount > 1;
        // return this.currentSampleCount > this.minSamples;
    }
    
    get canAddSample() {
        // Can add sample only if current count is less than max samples
        return this.currentSampleCount < this.maxSamples;
    }
    
    get isPending() {
        return this.props.productData?.acceptance === 'pending';
    }
    
    get isAccepted() {
        return this.props.productData?.acceptance === 'accepted';
    }
    
    get isRejected() {
        return this.props.productData?.acceptance === 'rejected';
    }
    
    get rejectionInfo() {
        return this.props.productData?.rejection;
    }
    
    get isFullRejection() {
        // Check if rejection quantity equals total product quantity
        const rejection = this.props.productData?.rejection;
        const productQty = this.props.product?.qty || 0;
        
        if (!rejection || !rejection.qty_rejected) {
            return false;
        }
        
        return rejection.qty_rejected >= productQty;
    }
    
    get rejectionTitle() {
        return this.isFullRejection 
            ? 'Semua hasil pemeriksaan barang tidak sesuai standar'
            : 'Sebagian hasil pemeriksaan barang tidak sesuai standar';
    }
    
    // ============================================================
    // EVENT HANDLERS
    // ============================================================
    
    onAddSampleClick() {
        this.props.onAddSample();
    }
    
    // Note: Sample callbacks (onRemove, onMeasurementChange, onAddMeasurementValue, onNoteChange)
    // are passed directly to SampleCard via props.
    // No wrapper methods needed since SampleCard handles productId internally.
    
    onAcceptAllClick() {
        this.props.onAcceptAll();
        // Auto-scroll to acceptance section after state update
        this.scrollToAcceptanceSection();
    }
    
    onRejectClick() {
        this.props.onRejectClick();
    }
    
    scrollToAcceptanceSection() {
        // Wait for DOM update, then scroll
        setTimeout(() => {
            const element = document.getElementById(`acceptance-section-${this.props.product.id}`);
            if (element) {
                element.scrollIntoView({ 
                    behavior: 'smooth', 
                    block: 'center'
                });
            }
        }, 100);
    }
    
    onCancelAcceptanceClick() {
        this.props.onCancelAcceptance();
    }
}

