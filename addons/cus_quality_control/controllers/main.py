from odoo import http
from odoo.http import request
from odoo.exceptions import AccessError
import json
import math
from .qc_history_helper import (
    generate_quality_control_with_history, mark_samples_as_amended
)
from .qc_sample_helper import (
    get_existing_qc_data, validate_submission_request,
    process_measurement_samples, process_rejection_data
)
import logging

_logger = logging.getLogger(__name__)


class QCFormController(http.Controller):
    """Controller for QC Form interface."""

    @http.route('/qc/form', type='http', auth='user', website=True)
    def qc_form(self):
        """Render the QC form page."""
        return request.render('cus_quality_control.qc_form_page', {
            'existing_data': None,
            'edit_mode': False,
        })

    # @http.route('/qc/form/edit/<int:picking_id>', type='http', auth='user', website=True)  # noqa
    # def qc_form_edit(self, picking_id):
    #     """Render QC form in edit mode with existing data."""
    #     # Check if user has Operational Manager or Administrator access
    #     is_operation_manager = request.env.user.has_group(
    #         'smsp_authorization.operation_manager'
    #     )
    #     is_administrator = request.env.user.has_group('base.group_system')

    #     if not (is_operation_manager or is_administrator):
    #         raise AccessError(
    #             "You don't have permission to access this page. Only "
    #             "Operational Managers and Administrators are allowed."
    #         )

    #     # Validate picking
    #     picking = request.env['stock.picking'].browse(picking_id)
    #     if not picking.exists():
    #         return request.redirect('/qc/form')

    #     # Validate state
    #     if picking.state == 'done':
    #         url = f'/web#id={picking_id}&model=stock.picking&view_type=form'
    #         return request.redirect(url)

    #     # Load existing data
    #     existing_data = get_existing_qc_data(picking_id)

    #     if not existing_data:
    #         return request.redirect('/qc/form')

    #     # Add quality_control HTML for client-side parsing
    #     existing_data['quality_control_html'] = picking.quality_control or ''

    #     return request.render('cus_quality_control.qc_form_page', {
    #         'existing_data': json.dumps(existing_data),
    #         'edit_mode': True,
    #     })

    @http.route('/qc/desktop/edit/<int:picking_id>', type='http', auth='user', website=True)  # noqa
    def qc_desktop_edit(self, picking_id):
        """Render QC form in edit mode with existing data."""
        # Check if user has Operational Manager or Administrator access
        # is_operation_manager = request.env.user.has_group(
        #     'smsp_authorization.operation_manager'
        # )
        # is_administrator = request.env.user.has_group('base.group_system')

        # if not (is_operation_manager or is_administrator):
        #     raise AccessError(
        #         "You don't have permission to access this page. Only "
        #         "Operational Managers and Administrators are allowed."
        #     )

        # Validate picking
        picking = request.env['stock.picking'].browse(picking_id)
        if not picking.exists():
            return request.redirect('/qc/desktop')

        # Validate state
        if picking.state == 'done':
            url = f'/web#id={picking_id}&model=stock.picking&view_type=form'
            return request.redirect(url)

        # Load existing data
        existing_data = get_existing_qc_data(picking_id)

        if not existing_data:
            return request.redirect('/qc/desktop')

        # Add quality_control HTML for client-side parsing
        existing_data['quality_control_html'] = picking.cus_quality_control or ''

        return request.render('cus_quality_control.qc_desktop_page', {
            'existing_data': json.dumps(existing_data),
            'edit_mode': True,
        })

    @http.route('/qc/api/pickings', type='jsonrpc', auth='user')
    def get_pickings(self, mode='create'):
        """Get list of stock pickings for QC.

        Args:
            mode (str): 'create' or 'edit'

        Mode 'create':
        - state = 'assigned' (Ready)
        - picking_type_id.code = 'incoming' (Receipt)
        - Has at least 1 product not yet submitted

        Mode 'edit':
        - state != 'done' (not validated yet)
        - picking_type_id.code = 'incoming' (Receipt)
        - Has at least 1 product with active QC samples
        """
        StockPicking = request.env['stock.picking']
        QualityCheckSample = request.env['cus.quality.check.sample']

        pickings = StockPicking.search([
            ('state', '=', 'assigned'),
            ('picking_type_id.code', '=', 'incoming'),
            ('move_ids', '!=', False),
        ], order='scheduled_date desc, id desc')

        result = []
        for picking in pickings:
            # Get unique product IDs that have active samples (submitted)
            # Only count active submissions
            submitted_samples = QualityCheckSample.search([
                ('picking_id', '=', picking.id),
                ('sample_status', '=', 'active')
            ])
            submitted_product_ids = list(set(
                submitted_samples.mapped('product_id').ids
            ))

            if mode == 'edit':
                # Edit mode: show receipts with QC data but not validated yet
                if len(submitted_product_ids) > 0:
                    result.append({
                        'id': picking.id,
                        'name': picking.name,
                        'partner_name': picking.partner_id.name or '',
                        'origin': picking.origin or '',
                        'product_count': len(submitted_product_ids),
                        'scheduled_date': (
                            picking.scheduled_date.strftime('%Y-%m-%d %H:%M:%S')
                            if picking.scheduled_date else ''
                        ),
                    })

            else:
                # Create mode: show receipts with unsubmitted products
                # Get all product IDs in this picking
                qc_moves = picking.move_ids.filtered(
                    lambda m: m.state != 'cancel'
                )
                all_product_ids = qc_moves.mapped('product_id').ids

                # Only show picking if there are unsubmitted products
                if len(submitted_product_ids) < len(all_product_ids):
                    result.append({
                        'id': picking.id,
                        'name': picking.name,
                        'partner_name': picking.partner_id.name or '',
                        'origin': picking.origin or '',
                        'product_count': len(qc_moves),
                        'scheduled_date': (
                            picking.scheduled_date.strftime('%Y-%m-%d %H:%M:%S')
                            if picking.scheduled_date else ''
                        ),
                    })

        return {'status': 'success', 'data': result}

    @http.route('/qc/api/reject_reasons', type='jsonrpc', auth='user')
    def get_reject_reasons(self):
        """Get list of active rejection reasons for dropdown."""
        QCRejectReason = request.env['cus.quality.reject.reason']

        reasons = QCRejectReason.search([('active', '=', True)], order='id')

        result = []
        for reason in reasons:
            result.append({
                'id': reason.id,
                'name': reason.name,
            })

        return {'status': 'success', 'data': result}

    @http.route(
        '/qc/api/picking/<int:picking_id>/qc_data',
        type='jsonrpc',
        auth='user'
    )
    def get_picking_qc_data(self, picking_id):
        """Get existing QC data for entire picking.
        
        Used for refresh persistence in edit mode.
        
        Returns:
            dict: Complete QC data for the picking
        """
        try:
            qc_data = get_existing_qc_data(picking_id)
            
            if not qc_data:
                return {
                    'status': 'success',
                    'data': None,
                    'message': 'No QC data found'
                }
            
            return {'status': 'success', 'data': qc_data}
        
        except Exception as e:
            _logger.error(f"Error getting QC data for picking {picking_id}: {str(e)}")
            return {'status': 'error', 'message': str(e)}
    
    @http.route(
        '/qc/api/picking/<int:picking_id>/product/<int:product_id>/qc_data',
        type='jsonrpc',
        auth='user'
    )
    def get_product_qc_data(self, picking_id, product_id):
        """Get existing QC data for a specific product in a picking.

        Used in edit mode to pre-fill form with existing data.

        Returns:
            dict: Product QC data with samples and rejection info
        """
        try:
            # Get full QC data for picking
            qc_data = get_existing_qc_data(picking_id)

            if not qc_data or 'products' not in qc_data:
                return {
                    'status': 'success',
                    'data': None,
                    'message': 'No QC data found'
                }

            # Find data for specific product
            product_data = None
            for prod in qc_data['products']:
                if prod['product_id'] == product_id:
                    product_data = prod
                    break

            if not product_data:
                return {
                    'status': 'success',
                    'data': None,
                    'message': 'No QC data for this product'
                }

            return {'status': 'success', 'data': product_data}

        except Exception as e:
            return {'status': 'error', 'message': str(e)}

    @http.route(
        '/qc/api/picking/<int:picking_id>/products',
        type='jsonrpc',
        auth='user'
    )
    def get_picking_products(self, picking_id, mode='create'):
        """Get list of products in a specific picking with enhanced QC data.

        Args:
            picking_id (int): Stock picking ID
            mode (str): 'create' or 'edit'

        Mode 'create': Show all products (filter submitted in frontend)
        Mode 'edit': Show only products with active QC samples
        """

        StockPicking = request.env['stock.picking']
        QualityPoint = request.env['quality.point']
        QualityCheck = request.env['quality.check']
        QualityCheckSample = request.env['cus.quality.check.sample']

        picking = StockPicking.browse(picking_id)
        if not picking.exists():
            return {'status': 'error', 'message': 'Picking not found'}

        # In edit mode, get products with active QC samples
        if mode == 'edit':
            qc_samples = QualityCheckSample.search([
                ('picking_id', '=', picking_id),
                ('sample_status', '=', 'active')
            ])
            qc_product_ids = set(qc_samples.mapped('product_id').ids)

            # Filter moves to only those with QC (Odoo 19+: move_ids, not move_ids_without_package)
            moves = picking.move_ids.filtered(
                lambda m: m.state != 'cancel'
                and m.product_id.id in qc_product_ids
            )
        else:
            moves = picking.move_ids.filtered(lambda m: m.state != 'cancel')

        products = []
        for move in moves:
            quality_points = QualityPoint.search([
                ('product_ids', 'in', move.product_id.id),
                ('picking_type_ids', 'in', picking.picking_type_id.id)
            ])

            parameters = []
            testing_pct = 0

            for qp in quality_points:
                # Use Odoo 17 standard field
                testing_pct = qp.testing_percentage_within_lot

                # Get allowed UOMs from cus.quality.parameter configuration
                ParamUom = request.env['cus.quality.parameter']
                config = ParamUom.search([('name', '=', qp.title)], limit=1)

                allowed_uoms = []
                if config:
                    allowed_uoms = config.get_allowed_uoms()

                parameters.append({
                    'id': qp.id,
                    'name': qp.title,
                    'norm_min': qp.tolerance_min or 0,
                    'norm_max': qp.tolerance_max or 0,
                    'testing_percentage': testing_pct,
                    'allowed_uoms': allowed_uoms,
                })

            # HYBRID APPROACH: Calculate minimum samples
            # Priority 1: Check if quality.check already exists (from Odoo
            # wizard)
            #             Uses qty_to_test field from quality.check
            # Priority 2: Calculate from testing_percentage_within_lot
            # Priority 3: Default to 1

            quality_check = QualityCheck.search([
                ('picking_id', '=', picking_id),
                ('product_id', '=', move.product_id.id)
            ], limit=1)

            if quality_check and quality_check.qty_to_test:
                # Use qty_to_test from existing quality.check
                min_samples = math.ceil(quality_check.qty_to_test)
                qty_source = 'quality_check'
            elif testing_pct and testing_pct > 0:
                # Fallback: Calculate from testing_percentage
                min_samples = math.ceil(move.product_uom_qty * testing_pct / 100)
                min_samples = max(1, min_samples)
                qty_source = 'calculated'
            else:
                # Final fallback
                min_samples = 1
                qty_source = 'default'

            # Check if product already has active samples (submitted)
            existing_samples = QualityCheckSample.search_count([
                ('picking_id', '=', picking_id),
                ('product_id', '=', move.product_id.id),
                ('sample_status', '=', 'active')  # Only count active samples
            ])
            is_submitted = existing_samples > 0

            products.append({
                'id': move.id,
                'product_id': move.product_id.id,
                'product_name': move.product_id.display_name,
                'qty': move.product_uom_qty,
                'uom': move.product_uom.name,
                'parameters': parameters,
                'min_samples': min_samples,
                'qty_source': qty_source,
                'is_submitted': is_submitted,
            })

        return {'status': 'success', 'data': products}

    @http.route('/qc/api/get_attachments', type='jsonrpc', auth='user')
    def get_attachments(self, **kw):
        """Get attachment data for displaying in edit mode.

        Expected payload:
        {
            'attachment_ids': [int, int, ...]
        }
        """
        try:
            attachment_ids = kw.get('attachment_ids', [])

            if not attachment_ids:
                return {'status': 'success', 'data': []}

            Attachment = request.env['ir.attachment']
            attachments = Attachment.browse(attachment_ids)

            result = []
            for att in attachments:
                if att.exists():
                    result.append({
                        'id': att.id,
                        'name': att.name,
                        'url': f'/web/image/{att.id}',
                    })

            return {'status': 'success', 'data': result}

        except Exception as e:
            return {'status': 'error', 'message': str(e)}

    @http.route(
        '/qc/api/upload_photos', type='jsonrpc', auth='user', methods=['POST']
    )
    def upload_photos(self, **kw):
        """Upload photos as attachments.

        Expected payload:
        {
            'attachments': [
                {
                    'name': 'photo.jpg',
                    'datas': 'base64_string',
                    'res_model': 'stock.picking',
                    'res_id': 123,
                    'description': 'QC Photo - Product Name'
                }
            ]
        }
        """
        try:
            attachments_data = kw.get('attachments', [])

            if not attachments_data:
                return {'status': 'success', 'attachment_ids': []}

            Attachment = request.env['ir.attachment']
            attachment_ids = []

            for att_data in attachments_data:
                attachment = Attachment.create({
                    'name': att_data.get('name'),
                    'datas': att_data.get('datas'),
                    'res_model': att_data.get('res_model'),
                    'res_id': att_data.get('res_id'),
                    'description': att_data.get('description', ''),
                })
                attachment_ids.append(attachment.id)

            return {
                'status': 'success',
                'attachment_ids': attachment_ids,
                'message': (
                    f'{len(attachment_ids)} photos uploaded successfully'
                )
            }

        except Exception as e:
            return {'status': 'error', 'message': str(e)}

    # =========================================================================
    # MAIN SUBMISSION ENDPOINT
    # =========================================================================

    @http.route('/qc/api/submit', type='jsonrpc', auth='user', methods=['POST'])
    def submit_qc(self, **kw):
        """Submit QC data for a single product.

        This endpoint has been refactored for better maintainability.
        Complex logic is delegated to helper methods.

        Expected payload:
        {
            'picking_id': int,
            'product_data': {
                'move_id': int,
                'product_id': int,
                'samples': [
                    {
                        'sample_number': int,
                        'note': str,
                        'attachment_ids': [int, ...],
                        'measurements': {
                            'point_id': value,
                            ...
                        }
                    }
                ],
                'rejection': {
                    'sample_id': int,
                    'qc_reject_reason_id': int,
                    'notes': str,
                    'reason_name': str,
                    'qty_rejected': float,
                }
            },
            'edit_mode': bool,
            'change_reason': str,
        }
        """
        try:
            # Extract payload
            picking_id = kw.get('picking_id')
            product_data = kw.get('product_data')
            edit_mode = kw.get('edit_mode', False)

            # 1. Validate request
            picking, error = validate_submission_request(
                picking_id, product_data, edit_mode
            )
            if error:
                return error

            # 2. Extract product data
            product_id = product_data.get('product_id')
            samples = product_data.get('samples', [])
            rejection = product_data.get('rejection')

            # 3. Determine version number and mark amendments
            # IMPORTANT: Do this BEFORE processing new samples
            if edit_mode:
                # Get change reason from payload
                change_reason = kw.get('change_reason', 'Data QC diubah')

                # Mark active samples as amended & get next version
                _, next_version = (
                    mark_samples_as_amended(
                        picking_id=picking_id,
                        product_id=product_id,
                        change_reason=change_reason
                    )
                )

                # CRITICAL: Flush changes to DB before creating new samples
                # This ensures amended status is committed before new active
                # samples are created (prevents unique constraint violation)
                request.env['cus.quality.check.sample'].flush_model()
            else:
                # Initial submission - version 1
                next_version = 1

            # 4. Process measurement samples (create only - simplified!)
            # New samples created with sample_status='active' and version set
            # Note: Old samples already marked as 'amended' - preserved
            process_measurement_samples(picking_id, product_id, samples, next_version)

            # 5. Process rejection data (create only - simplified!)
            process_rejection_data(picking_id, product_id, rejection, next_version)

            # 6. Regenerate HTML from database (now with history support)
            # HTML will include active samples + history accordion
            quality_control_html = generate_quality_control_with_history(picking_id)
            picking.write({'cus_quality_control': quality_control_html})

            return {'status': 'success', 'message': 'QC data submitted successfully'}

        except Exception as e:
            return {'status': 'error', 'message': str(e)}
