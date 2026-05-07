from odoo import fields, models


class QualityRejectReason(models.Model):
    _name = 'cus.quality.reject.reason'

    name = fields.Char('Reason', required=True)
    active = fields.Boolean(default=True, help='If inactive, it will not appear in the dropdown')
    description = fields.Text(help='Detail explanation of the rejection reason')

    _sql_constraints = [
        ('name_uniq', 'unique(name)', 'Name must be unique!')
    ]
