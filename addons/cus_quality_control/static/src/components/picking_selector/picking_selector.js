/** @odoo-module **/

import { Component, useState, useRef, onMounted, onPatched } from "@odoo/owl";

export class PickingSelector extends Component {
    static template = "cus_quality_control.PickingSelector";
    
    static props = {
        pickings: { type: Array },
        selectedPickingId: { type: Number, optional: true },
        onSelect: { type: Function },
        disabled: { type: Boolean, optional: true },
    };
    
    static defaultProps = {
        disabled: false,
    };
    
    setup() {
        this.state = useState({
            searchTerm: '',
            isOpen: false,
        });
        
        this.inputRef = useRef("searchInput");
        
        onMounted(() => {
            this.updateInputValue();
        });
        
        onPatched(() => {
            // Update input value when selectedPickingId changes OR when pickings data loads
            // IMPORTANT: This handles the case where data loads after component mount (staging/slow network)
            if (!this.state.isOpen) {
                this.updateInputValue();
            }
        });
    }
    
    get filteredPickings() {
        if (!this.state.searchTerm) {
            // Limit to 5 results when no search term (like old version)
            return this.props.pickings.slice(0, 5);
        }
        
        const term = this.state.searchTerm.toLowerCase();
        const filtered = this.props.pickings.filter(p => 
            p.name.toLowerCase().includes(term) ||
            p.origin?.toLowerCase().includes(term) ||
            p.partner_name?.toLowerCase().includes(term)
        );
        
        // Limit to 5 results (like old version)
        return filtered.slice(0, 5);
    }
    
    get selectedPicking() {
        return this.props.pickings.find(p => p.id === this.props.selectedPickingId);
    }
    
    updateInputValue() {
        // Update input value directly (uncontrolled approach like old version)
        // IMPORTANT: Wait for data to be available (handle async loading)
        if (!this.inputRef.el) return;
        
        if (this.props.selectedPickingId && this.selectedPicking) {
            const p = this.selectedPicking;
            this.inputRef.el.value = `${p.origin} - ${p.name} - ${p.partner_name} (${p.product_count || 0} Barang)`;
        } else if (this.props.selectedPickingId && !this.selectedPicking) {
            // Selected ID exists but data not loaded yet - keep placeholder
            // Will be updated when onPatched is called after data loads
            console.debug('PickingSelector: Waiting for picking data to load...');
        }
    }
    
    onFocus(ev) {
        if (this.props.disabled) {
            ev.target.blur(); // Remove focus if disabled
            return;
        }
        this.state.isOpen = true;
        // Clear search term to show all pickings (like old version)
        this.state.searchTerm = '';
    }
    
    onInput(ev) {
        if (this.props.disabled) return; // Don't allow input if disabled
        this.state.searchTerm = ev.target.value;
        this.state.isOpen = true;
    }
    
    onPickingClick(pickingId) {
        if (this.props.disabled) return; // Don't allow selection if disabled
        const picking = this.props.pickings.find(p => p.id === pickingId);
        if (picking && this.inputRef.el) {
            // Set input value directly (uncontrolled)
            const label = `${picking.origin} - ${picking.name} - ${picking.partner_name} (${picking.product_count || 0} Barang)`;
            this.inputRef.el.value = label;
            this.state.searchTerm = label;
        }
        this.props.onSelect(pickingId);
        this.state.isOpen = false;
    }
    
    closeDropdown() {
        this.state.isOpen = false;
        // Restore selected value when closing without selection
        if (this.props.selectedPickingId && this.inputRef.el) {
            const picking = this.selectedPicking;
            if (picking) {
                const label = `${picking.origin} - ${picking.name} - ${picking.partner_name} (${picking.product_count || 0} Barang)`;
                this.inputRef.el.value = label;
                this.state.searchTerm = label;
            }
        }
    }
}

