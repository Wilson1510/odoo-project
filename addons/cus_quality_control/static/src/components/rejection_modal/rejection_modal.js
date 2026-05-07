/** @odoo-module **/

import { Component, useState, onWillUpdateProps } from "@odoo/owl";

export class RejectionModal extends Component {
    static template = "cus_quality_control.RejectionModal";
    
    static props = {
        show: { type: Boolean },
        productName: { type: String },
        maxQty: { type: Number },
        uom: { type: String, optional: true },
        rejectReasons: { type: Array },
        existingRejection: { type: Object, optional: true },
        // Callbacks
        onConfirm: { type: Function },
        onCancel: { type: Function },
    };
    
    static defaultProps = {
        uom: '',
        existingRejection: null,
    };
    
    setup() {
        this.state = useState({
            reasonId: null,
            qtyRejected: '',
            notes: '',
            errors: [],
        });
        
        // Pre-fill if editing existing rejection
        onWillUpdateProps((nextProps) => {
            if (nextProps.show && nextProps.existingRejection) {
                this.prefillExisting(nextProps.existingRejection);
            } else if (nextProps.show && !nextProps.existingRejection) {
                this.resetForm();
            }
        });
    }
    
    // ============================================================
    // METHODS
    // ============================================================
    
    prefillExisting(rejection) {
        this.state.reasonId = rejection.qc_reject_reason_id || null;
        this.state.qtyRejected = rejection.qty_rejected || '';
        this.state.notes = rejection.notes || '';
        this.state.errors = [];
    }
    
    resetForm() {
        this.state.reasonId = null;
        this.state.qtyRejected = '';
        this.state.notes = '';
        this.state.errors = [];
    }
    
    validate() {
        const errors = [];
        
        if (!this.state.reasonId) {
            errors.push('Alasan penolakan harus dipilih');
        }
        
        const qty = parseInt(this.state.qtyRejected);
        if (isNaN(qty) || qty <= 0) {
            errors.push('Jumlah ditolak harus lebih dari 0');
        }
        
        if (qty > this.props.maxQty) {
            errors.push(`Jumlah ditolak tidak boleh lebih dari ${this.props.maxQty} ${this.props.uom}`);
        }
        
        this.state.errors = errors;
        return errors.length === 0;
    }
    
    // ============================================================
    // EVENT HANDLERS
    // ============================================================
    
    onReasonChange(ev) {
        this.state.reasonId = parseInt(ev.target.value) || null;
        this.state.errors = [];
    }
    
    onQtyChange(ev) {
        // Validate: Only allow positive integers (no decimals, no negative, no zero)
        let value = ev.target.value;
        
        // Remove any non-numeric characters
        value = value.replace(/[^0-9]/g, '');
        
        // If value is parsed as number, validate it's positive
        if (value !== '') {
            const numValue = parseInt(value);
            if (!isNaN(numValue) && numValue <= 0) {
                // Don't allow 0 or negative values
                value = '';
            }
        }
        
        // Update the input element and state
        ev.target.value = value;
        this.state.qtyRejected = value;
        this.state.errors = [];
    }
    
    onNotesChange(ev) {
        this.state.notes = ev.target.value;
    }
    
    onConfirmClick() {
        if (this.validate()) {
            this.props.onConfirm({
                qc_reject_reason_id: this.state.reasonId,
                qty_rejected: parseInt(this.state.qtyRejected),  // Use parseInt for integer
                notes: this.state.notes,
            });
        }
    }
    
    onCancelClick() {
        this.resetForm();
        this.props.onCancel();
    }
    
    onBackdropClick() {
        // Don't close on backdrop click to prevent accidental close
        // User must click Cancel button
    }
}

