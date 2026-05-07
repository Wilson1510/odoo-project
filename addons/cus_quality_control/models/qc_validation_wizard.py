from odoo import fields, models, api


class QCValidationWizard(models.TransientModel):
    """Wizard to confirm QC validation with pass/fail information."""

    _name = 'qc.validation.wizard'
    _description = 'QC Validation Confirmation Wizard'

    picking_id = fields.Many2one(
        'stock.picking',
        string='Picking',
        required=True,
        readonly=True
    )

    has_failed_items = fields.Boolean(
        string='Has Failed Items',
        compute='_compute_qc_status',
        store=False
    )

    validation_message = fields.Text(
        string='Validation Message',
        compute='_compute_qc_status',
        store=False
    )

    @api.depends('picking_id')
    def _compute_qc_status(self):
        """Compute QC status and prepare validation message."""
        for wizard in self:
            if not wizard.picking_id:
                wizard.has_failed_items = False
                wizard.validation_message = ''
                continue

            QCSample = self.env['cus.quality.check.sample']

            # Get all active samples for this picking
            qc_samples = QCSample.search([
                ('picking_id', '=', wizard.picking_id.id),
                ('sample_status', '=', 'active'),
            ])

            if not qc_samples:
                wizard.has_failed_items = False
                wizard.validation_message = (
                    'Tidak ada data QC untuk divalidasi.'
                )
                continue

            # Collect failed items
            failed_items = []

            # Group by product to show summary
            products = qc_samples.mapped('product_id')

            for product in products:
                product_samples = qc_samples.filtered(
                    lambda x: x.product_id == product
                )

                # Check if any sample has qc_status = 'fail'
                measurement_fails = product_samples.filtered(
                    lambda x: x.qc_status == 'fail'
                )

                # Check if any sample has rejection data
                rejection_samples = product_samples.filtered(
                    lambda x: x.qc_reject_reason_id or x.qty_rejected
                )

                # Collect info if there are failures
                if measurement_fails:
                    failed_items.append({
                        'product_name': product.display_name,
                        'qty_rejected': None,
                        'reject_reason': (
                            'Nilai pengukuran di luar toleransi'
                        ),
                        'notes': ''
                    })

                if rejection_samples:
                    # Summary per product for rejections
                    qty_values = [
                        s.qty_rejected for s in rejection_samples
                        if s.qty_rejected
                    ]
                    total_qty = sum(qty_values) if qty_values else 0

                    # Get rejection info from first sample
                    first_rejection = rejection_samples[0]
                    if first_rejection.qc_reject_reason_id:
                        reject_reason = (
                            first_rejection.qc_reject_reason_id.name
                        )
                    else:
                        reject_reason = '-'
                    notes = first_rejection.notes or '-'

                    failed_items.append({
                        'product_name': product.display_name,
                        'qty_rejected': total_qty,
                        'reject_reason': reject_reason,
                        'notes': notes
                    })

            # Build message
            if failed_items:
                wizard.has_failed_items = True
                message = '⚠️  PERHATIAN: Ada produk yang gagal QC\n\n'
                message += 'Produk yang gagal QC:\n'
                message += '=' * 60 + '\n\n'

                for item in failed_items:
                    message += f'• {item["product_name"]}\n'

                    if item['qty_rejected']:
                        qty = item["qty_rejected"]
                        message += f'  Qty Ditolak: {qty} KG\n'

                    message += f'  Alasan: {item["reject_reason"]}\n'

                    if item['notes'] and item['notes'] != '-':
                        message += f'  Catatan: {item["notes"]}\n'

                    message += '\n'

                message += '=' * 60 + '\n\n'
                message += 'Apakah Anda yakin ingin melanjutkan validasi?'

                wizard.validation_message = message
            else:
                wizard.has_failed_items = False
                wizard.validation_message = (
                    '✅  SEMUA PRODUK LOLOS QC\n\n'
                    'Hasil QC pada receipt ini akan divalidasi.\n\n'
                    'Proses yang akan dilakukan:\n'
                    '• Nilai pengukuran minimum akan digunakan untuk '
                    'validasi picking\n'
                    '• Nomor lot akan digenerate secara otomatis\n\n'
                    'Lanjutkan validasi?'
                )

    def action_confirm_validation(self):
        """Confirm and execute QC validation."""
        self.ensure_one()

        if self.picking_id:
            # Call the actual validation method
            self.picking_id.action_validate_qc()

        return {'type': 'ir.actions.act_window_close'}

    def action_cancel(self):
        """Cancel and close wizard."""
        return {'type': 'ir.actions.act_window_close'}
