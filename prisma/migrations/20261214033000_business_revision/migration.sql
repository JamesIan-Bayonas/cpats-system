-- Extend audit columns first. Preserve all existing MySQL enum ordinals.
ALTER TABLE `AuditLog`
  MODIFY COLUMN `previousState` ENUM('Draft', 'Pending_Business_Approval', 'Returned_for_Correction', 'Pending_Admin_Approval', 'Approved_Awaiting_PO', 'Awaiting_Check_Issuance', 'Ready_for_Purchase', 'Received_and_Closed', 'Declined', 'Pending_Business_Revision') NULL,
  MODIFY COLUMN `newState` ENUM('Draft', 'Pending_Business_Approval', 'Returned_for_Correction', 'Pending_Admin_Approval', 'Approved_Awaiting_PO', 'Awaiting_Check_Issuance', 'Ready_for_Purchase', 'Received_and_Closed', 'Declined', 'Pending_Business_Revision') NOT NULL;

ALTER TABLE `PurchaseRequest`
  MODIFY COLUMN `status` ENUM('Draft', 'Pending_Business_Approval', 'Returned_for_Correction', 'Pending_Admin_Approval', 'Approved_Awaiting_PO', 'Awaiting_Check_Issuance', 'Ready_for_Purchase', 'Received_and_Closed', 'Declined', 'Pending_Business_Revision') NOT NULL DEFAULT 'Draft';
