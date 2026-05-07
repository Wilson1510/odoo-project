/** @odoo-module **/

import { Component } from "@odoo/owl";

export class QcModeSelector extends Component {
    static template = "cus_quality_control.QcModeSelector";

    static props = {
        mode: { type: String },
        onModeChange: { type: Function },
    };
}
