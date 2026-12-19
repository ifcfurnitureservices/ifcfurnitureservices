'use client';
import { useState, useRef, useEffect, Suspense } from 'react';
import * as XLSX from 'xlsx';
import { createClient } from '@/app/utils/supabase/client';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Plus, Trash2, Edit2, Search, Package, MapPin,
  Upload, Eye, Check, X, AlertCircle, CheckCircle,
  Loader2, Calendar, List, FilePlus, Ban, Clock3,
  FileQuestion, User, ClipboardList, FileSpreadsheet, FileDown,
  Filter, ChevronLeft, ChevronRight, ArrowUpDown
} from 'lucide-react';
import { UploadLimitNotice, useFileUploadGuard } from '@/app/components/FileUploadHelper';
import ClientPageHeader from '@/app/components/client/ClientPageHeader';
import { FormSection, FieldLabel } from '@/app/components/client/FormBits';

type Tab = 'list' | 'create';
type FormStep = 'form' | 'review' | 'success';

// Mandatory fields for the Create / Edit order popup
const REQUIRED_FORM_FIELDS = [
  { key: 'order_date', name: 'Order Date' },
  { key: 'order_id', name: 'Order ID' },
  { key: 'customer_name', name: 'Customer Name' },
  { key: 'phone', name: 'Phone Number' },
  { key: 'service_company', name: 'Service Company' },
  { key: 'sku', name: 'SKU' },
  { key: 'product_name', name: 'Product Name' },
  { key: 'quantity', name: 'Quantity' },
  { key: 'address', name: 'Address' },
  { key: 'city', name: 'City' },
  { key: 'state', name: 'State' },
  { key: 'pincode', name: 'Pincode' },
  { key: 'type_of_service', name: 'Type of Service' },
  { key: 'scheduled_date', name: 'Schedule Date' },
];

type StatusFilter = 'all' | 'pending' | 'in_progress' | 'completed' | 'cancelled';

const EMPTY_FORM = {
  date_str: '',
  order_id: '',
  job_id: '', 
  customer_name: '',
  phone: '',
  email: '',
  user_id: null as string | null, // <-- Fixes TS error when adding a string ID
  client: '',
  client_id: '',                  // <-- Fixes the missing field error
  service_company: '',
  sku: '',
  product_name: '',
  quantity: '1',
  image_url: '',
  pincode: '',
  city: '',
  address: '',
  location_details: '',
  landmark: '',
  state: '',
  remarks: '',
  type_of_service: '',
  scheduled_date: '',
  product_link: '',
  // NEW FIELDS
  order_date: '',
  invoice_no: '',
  invoice_date: '',
};

const SERVICE_TYPES = [
  'Delivery',
  'Delivery & Installation',
  'Furniture Installation',
  'Furniture Dismantling',
  'Repair & Modification',
  'Reverse Pickup',
  'Store Display Setup'
];

type UploadError = { row: number; label: string; issues: string[] };

/** Turns the admin-assigned clients.service_type value into canonical names (same order as SERVICE_TYPES). */
const toAllowedServices = (raw: unknown): string[] => {
  const list: string[] = Array.isArray(raw)
    ? raw.map(String)
    : typeof raw === 'string' && raw.trim() ? raw.split(',') : [];
  const wanted = new Set(list.map(v => v.trim().toLowerCase()));
  return SERVICE_TYPES.filter(s => wanted.has(s.toLowerCase()));
};

// Helper to extract the 2-letter code based on the first selected service
const getServiceCode = (servicesStr: string) => {
  if (!servicesStr) return 'XX';
  const firstService = servicesStr.split(',')[0].trim();
  switch (firstService) {
    case 'Delivery': return 'DE';
    case 'Delivery & Installation': return 'DI';
    case 'Furniture Installation': return 'FI';
    case 'Furniture Dismantling': return 'FD';
    case 'Repair & Modification': return 'RM';
    case 'Reverse Pickup': return 'RP';
    case 'Store Display Setup': return 'SD';
    default: return 'XX';
  }
};

const STATUS_FILTERS: { id: StatusFilter; label: string; icon: any }[] = [
  { id: 'all', label: 'All', icon: List },
  { id: 'pending', label: 'Pending', icon: Calendar },
  { id: 'in_progress', label: 'In Progress', icon: Clock3 },
  { id: 'completed', label: 'Completed', icon: Check },
  { id: 'cancelled', label: 'Cancelled', icon: Ban },
];

const ORDER_TABLE_COLUMNS = [
  { label: 'Job ID', key: 'job_id' }, 
  { label: 'Customer', key: 'customer_name' },
  { label: 'Product', key: 'product_name' },
  { label: 'Service', key: 'type_of_service' },
  { label: 'Schedule Date', key: 'scheduled_date' },
  { label: 'Status', key: 'status' },
];

// Canonical column names (without the "*" marker). Used internally when reading rows.
const IMPORT_COLUMNS = [
  'Date', 'OrderId', 'Customer Name', 'Phone', 'Email', 'Client',
  'Service Company', 'SKU', 'Product Name', 'Qty', 'Image', 'Pincode',
  'City', 'Address', 'Location', 'Landmark', 'State',
  'Remarks / Special Comments', 'Type of Service', 'Schedule Date', 'PRODUCT LINK'
];

// Mandatory columns — shown with a trailing "*" in the sample format
const EXCEL_REQUIRED_FIELDS = [
  'Date', 'OrderId', 'Customer Name', 'Phone', 'Client', 'Service Company',
  'SKU', 'Product Name', 'Qty', 'Pincode', 'City', 'Address', 'State',
  'Type of Service', 'Schedule Date'
];

// Header as it appears in the downloadable sample (required columns get "*")
const headerLabel = (col: string) => (EXCEL_REQUIRED_FIELDS.includes(col) ? `${col}*` : col);

// Strip the "*" marker / extra spaces from uploaded headers so "Date*", "Date *" and "Date" all map to "Date"
const normalizeRowKeys = (row: Record<string, any>) => {
  const out: Record<string, any> = {};
  Object.entries(row).forEach(([k, v]) => {
    const key = k.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    if (out[key] === undefined || out[key] === '') out[key] = v;
  });
  return out;
};

const SAMPLE_ROW = {
  'Date': '2026-07-02',
  'OrderId': 'ORD-SAMPLE-123',
  'Customer Name': 'John Doe (example)',
  'Phone': '9800000000',
  'Email': 'john@example.com',
  'Client': 'Sample Client Ltd',
  'Service Company': 'Sample Service Co',
  'SKU': 'SKU-001',
  'Product Name': 'Sample Furniture Name',
  'Qty': 1,
  'Image': 'https://example.com/img.jpg',
  'Pincode': '110001',
  'City': 'New Delhi',
  'Address': '123, Sample Street',
  'Location': 'Ground Floor',
  'Landmark': 'Near Metro Station',
  'State': 'Delhi',
  'Remarks / Special Comments': 'Handle with care',
  'Type of Service': 'Delivery & Installation',
  'Schedule Date': '2026-07-02',
  'PRODUCT LINK': 'https://example.com/product'
};

const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
  completed: { cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200', label: '✓ Completed' },
  cancelled: { cls: 'bg-red-50 text-red-700 border border-red-200', label: '✕ Cancelled' },
  in_progress: { cls: 'bg-blue-50 text-blue-700 border border-blue-200', label: '● In Progress' },
  pending: { cls: 'bg-amber-50 text-amber-700 border border-amber-200', label: '○ Pending' },
};

const TEMPLATE_PLACEHOLDER_VALUES = new Set([
  'client',
  'auto generate',
  'by instafitcore team',
]);

const isTemplatePlaceholderRow = (row: any): boolean => {
  const candidateFields = [
    'Client', 'SKU', 'Product Name', 'PRODUCT LINK',
    'Address', 'City', 'State', 'Pincode', 'Type of Service',
  ];
  const placeholderHits = candidateFields.filter(f => {
    const v = row[f];
    return v && TEMPLATE_PLACEHOLDER_VALUES.has(v.toString().trim().toLowerCase());
  });
  return placeholderHits.length >= 4;
};

const excelSerialToDateStr = (val: any): string => {
  if (val === null || val === undefined || val === '') return '';
  const str = val.toString().trim();

  if (/^\d+(\.\d+)?$/.test(str)) {
    const serial = Number(str);
    const utcDays = Math.floor(serial - 25569); 
    const utcMs = utcDays * 86400 * 1000;
    const date = new Date(utcMs);
    if (!isNaN(date.getTime())) {
      return date.toISOString().split('T')[0];
    }
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(str)) {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
  }

  return '';
};

// ── Inner component handling the logic ──
function ClientOrdersContent() {
  const router = useRouter();
  const supabase = createClient();
  const searchParams = useSearchParams();
  const urlStatus = searchParams.get('status');
  const { processSingleFile, FileUploadModals } = useFileUploadGuard();

  const [clientData, setClientData] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [orders, setOrders] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [clientsList, setClientsList] = useState<any[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [editingOrder, setEditingOrder] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [uploadErrors, setUploadErrors] = useState<UploadError[]>([]);
  // Service types the admin assigned to this client (Client Credentials → Assign Service Type(s))
  const [allowedServices, setAllowedServices] = useState<string[]>([]);
  const [servicesLoaded, setServicesLoaded] = useState(false);
  
  const [uploading, setUploading] = useState(false);
  const [viewOrder, setViewOrder] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<Tab>('list');
  const [formStep, setFormStep] = useState<FormStep>('form');
  const [createdOrder, setCreatedOrder] = useState<any>(null);
  const [missingKeys, setMissingKeys] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    ...EMPTY_FORM,
    scheduled_date: new Date().toISOString().split('T')[0],
    order_date: new Date().toISOString().split('T')[0],
    invoice_date: new Date().toISOString().split('T')[0],
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Read URL parameters from KPI cards
  useEffect(() => {
    if (urlStatus && ['all', 'pending', 'in_progress', 'completed', 'cancelled'].includes(urlStatus)) {
      setStatusFilter(urlStatus as StatusFilter);
      setActiveTab('list');
    }
  }, [urlStatus]);

  useEffect(() => {
    const storedUser = localStorage.getItem('clientUser');
    if (!storedUser) {
      router.push('/');
      return;
    }
    const parsedUser = JSON.parse(storedUser);
    setClientData(parsedUser);
    setAuthChecked(true);
  }, [router]);

  useEffect(() => {
    if (clientData?.id) {
      fetchOrders(clientData.id);
      fetchDropdownData();
      fetchAllowedServices(clientData);
    }
  }, [clientData]);

  // Always read the latest assignment from the DB so admin changes apply without re-login
  const fetchAllowedServices = async (user: any) => {
    const { data, error } = await supabase
      .from('clients')
      .select('service_type')
      .eq('id', user.id)
      .single();
    const raw = !error && data ? data.service_type : user.service_type;
    setAllowedServices(toAllowedServices(raw));
    setServicesLoaded(true);
  };

  const fetchOrders = async (clientId: string) => {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('client_id', clientId) 
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Fetch error:', error);
      setErrorMsg('Failed to load your orders. Please contact support.');
    } else if (data) {
      setOrders(data);
    }
  };

  const fetchDropdownData = async () => {
    const { data: usersData } = await supabase.from('users').select('id, full_name, email, phone');
    if (usersData) setUsersList(usersData);

    const { data: clientsData } = await supabase.from('clients').select('*');
    if (clientsData) setClientsList(clientsData);
  };

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 3500);
  };

  const generateOrderId = async () => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    const dateStr = `${dd}${mm}${yyyy}`;
    const prefix = `ORDINST-${dateStr}`;

    const { data, error } = await supabase
      .from('orders')
      .select('order_id')
      .like('order_id', `${prefix}%`);

    if (error) {
      console.error('Order ID fetch error:', error);
    }

    let maxSeq = 0;
    const seqPattern = new RegExp(`^${prefix}(\\d{4,})$`);
    (data || []).forEach((row: any) => {
      const idStr = (row.order_id || '').toString();
      const match = idStr.match(seqPattern);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxSeq) maxSeq = num;
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(5, '0');
    return `${prefix}${nextSeq}`;
  };

  // NEW: Invoice number generator (mirrors admin panel logic)
  const generateInvoiceNo = async () => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    const dateStr = `${dd}${mm}${yyyy}`;
    const prefix = `INV-INST-${dateStr}`;

    const { data, error } = await supabase
      .from('orders')
      .select('invoice_no')
      .like('invoice_no', `${prefix}%`);

    if (error) console.error('Invoice fetch error:', error);

    let maxSeq = 0;
    const seqPattern = new RegExp(`^${prefix}(\\d{4,})$`);
    (data || []).forEach((row: any) => {
      const idStr = (row.invoice_no || '').toString();
      const match = idStr.match(seqPattern);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxSeq) maxSeq = num;
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(5, '0');
    return `${prefix}${nextSeq}`;
  };

  // Continuous IFSC-CODE-XXXX format based on service type
  const generateJobId = async (serviceStr: string) => {
    const code = getServiceCode(serviceStr);
    
    const { data, error } = await supabase
      .from('orders')
      .select('job_id')
      .like('job_id', `IFSC-%`);

    if (error) {
      console.error('Job ID fetch error:', error);
    }

    let maxSeq = 0;
    const seqPattern = /^IFSC-[A-Z]{2}-(\d{4,})$/;
    (data || []).forEach((row: any) => {
      const idStr = (row.job_id || '').toString();
      const match = idStr.match(seqPattern);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxSeq) maxSeq = num;
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(5, '0');
    return `IFSC-${code}-${nextSeq}`;
  };

  const handleCreateNewOrder = async () => {
    setEditingOrder(null);
    setErrorMsg('');
    setFormStep('form');
    setCreatedOrder(null);
    setMissingKeys([]);
    setActiveTab('create');
    
    // Generate both Order ID and Invoice No upfront
    const newOrderId = await generateOrderId();
    const newInvoiceNo = await generateInvoiceNo(); 
    const todayStr = new Date().toISOString().split('T')[0];
    
    setFormData({ 
      ...EMPTY_FORM, 
      scheduled_date: todayStr, 
      job_id: '', // Left blank to be generated exactly on save to ensure accurate code
      order_id: newOrderId,
      type_of_service: allowedServices.length === 1 ? allowedServices[0] : '',
      client: clientData?.full_name || '',
      client_id: clientData?.id || '',
      order_date: todayStr,
      invoice_no: newInvoiceNo, // <-- Updated: Now pre-fills the generated invoice number
      invoice_date: todayStr,
    });
  };

  const handleCustomerSelect = async (name: string) => {
    const matchedUser = usersList.find(u => u.full_name === name);

    if (matchedUser) {
      setFormData(prev => ({
        ...prev,
        customer_name: name,
        phone: matchedUser.phone || '',
        email: matchedUser.email || '',
        user_id: matchedUser.id,
      }));
    }
  };

  const handleClientSelect = async (name: string) => {
    if (!name) {
      setFormData(prev => ({
        ...prev,
        client: '',
        client_id: '',
      }));
      return;
    }

    const matchedClient = clientsList.find(c => c.full_name === name);

    if (matchedClient) {
      const newOrderId = await generateOrderId();

      setFormData(prev => ({
        ...prev,
        client: name,
        client_id: matchedClient.client_id || '',
        order_id: prev.order_id || newOrderId, 
      }));
    }
  };

  const validateForm = () => {
    const missing = REQUIRED_FORM_FIELDS.filter(
      f => !formData[f.key as keyof typeof formData]?.toString().trim()
    );
    if (formData.type_of_service && !allowedServices.includes(formData.type_of_service)) {
      setMissingKeys(['type_of_service', ...missing.map(f => f.key)]);
      setErrorMsg(
        allowedServices.length
          ? `"${formData.type_of_service}" is not assigned to your account. Please choose one of: ${allowedServices.join(', ')}.`
          : 'No service types are assigned to your account. Please contact the admin.'
      );
      return false;
    }
    setMissingKeys(missing.map(f => f.key));
    if (missing.length > 0) {
      setErrorMsg(
        missing.length === 1
          ? `${missing[0].name} is required.`
          : `Please fill in the required fields: ${missing.map(f => f.name).join(', ')}.`
      );
      return false;
    }
    setErrorMsg('');
    return true;
  };

  const handleReview = () => {
    if (validateForm()) setFormStep('review');
  };

  const handleSave = async () => {
    if (!clientData?.id) {
      setErrorMsg('You must be logged in to create an order.');
      return;
    }

    if (!validateForm()) {
      setFormStep('form');
      return;
    }

    setSaving(true);
    setErrorMsg('');

    try {
      const todayStr = new Date().toISOString().split('T')[0];

      let orderDataToSave: any = {
        ...formData,
        quantity: Number(formData.quantity) || 1,
        client_id: clientData.id, 
        // FIX: Force their name here just in case the form dropdown was skipped
        client: clientData?.full_name || formData.client,
      };

      if (editingOrder) {
        orderDataToSave.status = editingOrder.status;
        orderDataToSave.job_id = formData.job_id || editingOrder.job_id || await generateJobId(formData.type_of_service);
        orderDataToSave.order_id = formData.order_id || editingOrder.order_id;
        orderDataToSave.user_id = editingOrder.user_id;
        // NEW FIELDS
        orderDataToSave.invoice_no = formData.invoice_no || editingOrder.invoice_no || await generateInvoiceNo();
        orderDataToSave.invoice_date = editingOrder.invoice_date || todayStr;

        const { error } = await supabase
          .from('orders')
          .update(orderDataToSave)
          .eq('id', editingOrder.id)
          .eq('client_id', clientData.id); 

        if (error) throw error;
        showSuccess('Order updated successfully!');
        closeModal();
      } else {
        orderDataToSave.job_id = await generateJobId(formData.type_of_service);
        orderDataToSave.order_id = formData.order_id || await generateOrderId();
        orderDataToSave.status = 'pending';
        // NEW FIELDS
        orderDataToSave.invoice_no = formData.invoice_no || await generateInvoiceNo();
        orderDataToSave.invoice_date = todayStr;

        const { error } = await supabase.from('orders').insert([orderDataToSave]);
        if (error) throw error;
        setCreatedOrder(orderDataToSave);
        setFormStep('success');
        showSuccess('Order created successfully!');
      }

      fetchOrders(clientData.id);
    } catch (error: any) {
      if (error.code === '23505') {
        setErrorMsg('Duplicate! An order with this SKU already exists.');
      } else {
        setErrorMsg('Error saving order: ' + error.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!clientData?.id) return;
    if (confirm('Are you sure you want to delete this order?')) {
      setErrorMsg('');
      const { error } = await supabase
        .from('orders')
        .delete()
        .eq('id', id)
        .eq('client_id', clientData.id); 

      if (error) {
        setErrorMsg('Failed to delete: ' + error.message);
      } else {
        showSuccess('Order deleted successfully!');
        fetchOrders(clientData.id);
      }
    }
  };

  const resetForm = () => {
    setEditingOrder(null);
    const todayStr = new Date().toISOString().split('T')[0];
    setFormData({
      ...EMPTY_FORM,
      scheduled_date: todayStr,
      order_date: todayStr,
      invoice_date: todayStr,
    });
    setErrorMsg('');
    generateOrderId().then(id => setFormData(prev => (prev.order_id ? prev : { ...prev, order_id: id })));
  };

  const closeModal = () => {
    resetForm();
    setFormStep('form');
    setCreatedOrder(null);
    setMissingKeys([]);
    setActiveTab('list');
  };

  // Lock page scroll + close on Escape while the order popup is open
  useEffect(() => {
    if (activeTab !== 'create') return;
    document.body.classList.add('overflow-hidden');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) closeModal(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('overflow-hidden');
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, saving]);

  const startEdit = async (order: any) => {
    setEditingOrder(order);
    setFormStep('form');
    setCreatedOrder(null);
    setMissingKeys([]);

    const resolvedJobId = order.job_id || await generateJobId(order.type_of_service);
    const resolvedInvoiceNo = order.invoice_no || await generateInvoiceNo();
    const todayStr = new Date().toISOString().split('T')[0];

    setFormData({
      date_str: order.date_str || '',
      order_id: order.order_id || '',
      job_id: resolvedJobId,
      customer_name: order.customer_name || '',
      phone: order.phone || '',
      email: order.email || '',
      user_id: order.user_id || null,
      client: order.client || '',
      client_id: order.client_id || '',
      service_company: order.service_company || '',
      sku: order.sku || '',
      product_name: order.product_name || '',
      quantity: order.quantity?.toString() || '1',
      image_url: order.image_url || '',
      pincode: order.pincode || '',
      city: order.city || '',
      address: order.address || '',
      location_details: order.location_details || '',
      landmark: order.landmark || '',
      state: order.state || '',
      remarks: order.remarks || '',
      type_of_service: order.type_of_service || '',
      scheduled_date: order.scheduled_date || order.purchase_date || '',
      product_link: order.product_link || '',
      // NEW FIELDS
      order_date: order.order_date || todayStr,
      invoice_no: resolvedInvoiceNo,
      invoice_date: order.invoice_date || todayStr,
    });
    setErrorMsg('');
    setActiveTab('create');
  };

  const downloadSampleFormat = () => {
    try {
      const labelledRow: Record<string, any> = {};
      IMPORT_COLUMNS.forEach(k => { labelledRow[headerLabel(k)] = (SAMPLE_ROW as any)[k]; });
      if (allowedServices.length) labelledRow[headerLabel('Type of Service')] = allowedServices[0];
      const ws = XLSX.utils.json_to_sheet([labelledRow], { header: IMPORT_COLUMNS.map(headerLabel) });
      const cols = IMPORT_COLUMNS.map(k => ({
        wch: Math.min(40, Math.max(12, headerLabel(k).length, String((SAMPLE_ROW as any)[k] || '').length))
      }));
      ws['!cols'] = cols;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Sample Format');
      const svcRows = allowedServices.length
        ? allowedServices.map(s => ({ 'Type of Service (copy exactly, one per row)': s }))
        : [{ 'Type of Service (copy exactly, one per row)': 'No service types assigned — contact admin' }];
      const svcWs = XLSX.utils.json_to_sheet(svcRows);
      svcWs['!cols'] = [{ wch: 48 }];
      XLSX.utils.book_append_sheet(wb, svcWs, 'Allowed Service Types');
      XLSX.writeFile(wb, `INSTAFITCORE_Bulk_Import_Sample.xlsx`);
      showSuccess('Sample format downloaded.');
    } catch (err) {
      setErrorMsg('Failed to download sample format.');
    }
  };

  const processOrders = async (ordersData: any[], firstDataExcelRow: number = 2) => {
    if (!clientData?.id) {
      setErrorMsg('You must be logged in to import orders.');
      return;
    }

    if (!servicesLoaded) {
      setErrorMsg('Still loading your assigned service types. Please try again in a moment.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploading(true);
    setErrorMsg('');
    setUploadErrors([]);

    const validationErrors: UploadError[] = [];
    const allowedList = allowedServices.join(', ');
    const validOrdersToProcess: any[] = [];

    ordersData.forEach((rawRow, index) => {
      const excelRowNum = firstDataExcelRow + index; 
      const row = normalizeRowKeys(rawRow);

      if (isTemplatePlaceholderRow(row)) return;

      const hasAnyData = Object.values(row).some(
        v => v !== undefined && v !== null && v.toString().trim() !== ''
      );
      if (!hasAnyData) return;

      const missingFields: string[] = [];
      EXCEL_REQUIRED_FIELDS.forEach(field => {
        const val = row[field];
        if (val === undefined || val === null || val.toString().trim() === '') {
          missingFields.push(field);
        }
      });

      const rowErrors: string[] = [];
      if (missingFields.length > 0) rowErrors.push(`Missing: ${missingFields.join(', ')}`);

      // Type of Service must match an assigned service name exactly (one per row)
      const service = (row['Type of Service'] ?? '').toString().replace(/\s+/g, ' ').trim();
      if (service) {
        const caseMatch = SERVICE_TYPES.find(s => s.toLowerCase() === service.toLowerCase());
        if (allowedServices.length === 0) {
          rowErrors.push('No service types are assigned to your account. Please contact the admin.');
        } else if (/[,;/|]/.test(service) && !caseMatch) {
          rowErrors.push(`Type of Service "${service}" has more than one value. Only one service is allowed per row. Allowed: ${allowedList}`);
        } else if (allowedServices.includes(service)) {
          row['Type of Service'] = service;
        } else if (caseMatch && caseMatch !== service && allowedServices.includes(caseMatch)) {
          rowErrors.push(`Type of Service "${service}" does not match the exact name. Use "${caseMatch}"`);
        } else if (caseMatch) {
          rowErrors.push(`Type of Service "${caseMatch}" is not assigned to your account. Allowed: ${allowedList}`);
        } else {
          rowErrors.push(`Type of Service "${service}" is not a valid service name. Allowed: ${allowedList}`);
        }
      }

      if (rowErrors.length > 0) {
        const label = [row['OrderId'], row['Customer Name']].map(v => (v ?? '').toString().trim()).filter(Boolean).join(' · ');
        validationErrors.push({ row: excelRowNum, label, issues: rowErrors });
      } else {
        validOrdersToProcess.push(row);
      }
    });

    if (validationErrors.length > 0) {
      setUploadErrors(validationErrors);
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return; 
    }

    if (validOrdersToProcess.length === 0) {
      setErrorMsg('No valid data found. Ensure your file has filled rows.');
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    const dateStr = `${dd}${mm}${yyyy}`;
    const orderPrefix = `ORDINST-${dateStr}`;
    const invPrefix = `INV-INST-${dateStr}`;
    const todayStr = today.toISOString().split('T')[0];

    const { data: orderData } = await supabase
      .from('orders')
      .select('order_id')
      .like('order_id', `${orderPrefix}%`);
      
    const { data: jobData } = await supabase
      .from('orders')
      .select('job_id')
      .like('job_id', 'IFSC-%');

    // NEW: fetch existing invoice numbers for today's prefix
    const { data: invData } = await supabase
      .from('orders')
      .select('invoice_no')
      .like('invoice_no', `${invPrefix}%`);

    const orderSeqPattern = new RegExp(`^${orderPrefix}(\\d{4,})$`);
    const jobSeqPattern = /^IFSC-[A-Z]{2}-(\d{4,})$/;
    const invSeqPattern = new RegExp(`^${invPrefix}(\\d{4,})$`);

    let currentOrderCount = 0;
    (orderData || []).forEach((row: any) => {
      const match = (row.order_id || '').toString().match(orderSeqPattern);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > currentOrderCount) currentOrderCount = num;
      }
    });

    let currentJobCount = 0;
    (jobData || []).forEach((row: any) => {
      const match = (row.job_id || '').toString().match(jobSeqPattern);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > currentJobCount) currentJobCount = num;
      }
    });

    // NEW: track invoice sequence for this batch
    let currentInvCount = 0;
    (invData || []).forEach((row: any) => {
      const match = (row.invoice_no || '').toString().match(invSeqPattern);
      if (match) currentInvCount = Math.max(currentInvCount, parseInt(match[1], 10));
    });

    const mappedOrders = validOrdersToProcess.map((o) => {
      const matchedUser = usersList.find(u => u.full_name === o['Customer Name']);
      
      let finalOrderId = o['OrderId']?.toString() || '';
      if (!finalOrderId) {
        currentOrderCount++;
        finalOrderId = `${orderPrefix}${String(currentOrderCount).padStart(5, '0')}`;
      }

      currentJobCount++;
      const serviceCode = getServiceCode(o['Type of Service']);
      const finalJobId = `IFSC-${serviceCode}-${String(currentJobCount).padStart(5, '0')}`;

      // NEW: sequential invoice number for this row
      currentInvCount++;
      const finalInvoiceNo = `${invPrefix}${String(currentInvCount).padStart(5, '0')}`;

      return {
        client_id: clientData.id, 
        date_str: excelSerialToDateStr(o['Date']),
        // FIX: Automatically attach the logged-in client's name so it shows in Admin Panel
        client: clientData?.full_name || o['Client'] || '',
        service_company: o['Service Company'] || '',
        order_id: finalOrderId,
        job_id: finalJobId,
        customer_name: o['Customer Name'] || '',
        phone: o['Phone']?.toString() || matchedUser?.phone || '',
        email: o['Email'] || matchedUser?.email || '',
        user_id: matchedUser?.id || null,
        sku: o['SKU']?.toString() || '',
        product_name: o['Product Name'] || '',
        quantity: Number(o['Qty']) || 1,
        image_url: o['Image'] || '',
        pincode: o['Pincode']?.toString() || '',
        city: o['City'] || '',
        address: o['Address'] || '',
        location_details: o['Location'] || '',
        landmark: o['Landmark'] || '',
        state: o['State'] || '',
        remarks: o['Remarks / Special Comments'] || '',
        type_of_service: o['Type of Service'] || '',
        scheduled_date: excelSerialToDateStr(o['Schedule Date']) || new Date().toISOString().split('T')[0],
        product_link: o['PRODUCT LINK'] || '',
        status: 'pending',
        // NEW FIELDS
        order_date: todayStr,
        invoice_no: finalInvoiceNo,
        invoice_date: todayStr,
      };
    });

    const { error, data } = await supabase
      .from('orders')
      .upsert(mappedOrders, { onConflict: 'order_id,sku', ignoreDuplicates: true })
      .select();

    if (error) {
      console.error('Import error:', error);
      setErrorMsg('Database error during upload: ' + error.message);
    } else {
      const importedCount = data?.length ?? 0;
      const skippedCount = mappedOrders.length - importedCount;
      showSuccess(
        skippedCount > 0
          ? `Import complete! ${importedCount} new order${importedCount !== 1 ? 's' : ''} added, ${skippedCount} duplicate${skippedCount !== 1 ? 's' : ''} skipped.`
          : `Import complete! ${importedCount} order${importedCount !== 1 ? 's' : ''} added.`
      );
      fetchOrders(clientData.id);
    }

    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    const file = await processSingleFile(rawFile);
    if (!file) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary', cellDates: true });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json(sheet, {
          raw: false,
          dateNF: 'yyyy-mm-dd',
          defval: '',
          blankrows: true,
        });
        if (json.length === 0) {
          setErrorMsg('The uploaded file appears to be empty.');
          if (fileInputRef.current) fileInputRef.current.value = '';
          return;
        }
        const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
        const headerExcelRow = range.s.r + 1;
        const firstDataExcelRow = headerExcelRow + 1;
        processOrders(json, firstDataExcelRow);
      } catch (err: any) {
        setErrorMsg('Could not read the file. Make sure it is a valid .xlsx or .xls file.');
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setErrorMsg('Failed to read the file.');
    };
    reader.readAsBinaryString(file);
  };

  const setField = (key: string, value: any) => {
    setFormData(prev => ({ ...prev, [key]: value }));
    if (missingKeys.includes(key)) setMissingKeys(prev => prev.filter(k => k !== key));
  };

  const handleServiceTypeChange = (service: string) => setField('type_of_service', service);

  const fieldCls = (key: string, extra = '') =>
    `w-full px-3.5 py-2.5 rounded-lg text-sm outline-none transition bg-white text-gray-900 placeholder-gray-400 border ${missingKeys.includes(key)
      ? 'border-red-300 ring-2 ring-red-100 focus:border-red-400'
      : 'border-gray-200 hover:border-gray-300 focus:border-[#8ED26B] focus:ring-2 focus:ring-[#8ED26B]/20'} ${extra}`;
  const readonlyCls = 'w-full px-3.5 py-2.5 rounded-lg text-sm outline-none border border-dashed border-gray-200 bg-gray-50 text-gray-500 font-medium cursor-not-allowed placeholder-gray-400';

  const filtered = orders.filter(o => {
    const matchesSearch =
      o.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      o.email?.toLowerCase().includes(search.toLowerCase()) ||
      o.phone?.toLowerCase().includes(search.toLowerCase()) ||
      o.city?.toLowerCase().includes(search.toLowerCase()) ||
      o.job_id?.toLowerCase().includes(search.toLowerCase()) ||
      o.order_id?.toLowerCase().includes(search.toLowerCase());

    const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalOrders = orders.length;
  const pendingOrders = orders.filter(o => o.status === 'pending').length;
  const completedOrders = orders.filter(o => o.status === 'completed').length;

  const StatusBadge = ({ status }: { status: string }) => {
    const map: Record<string, { label: string; cls: string }> = {
      completed:   { label: '✓ Completed',   cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
      cancelled:   { label: '✕ Cancelled',   cls: 'bg-red-50 text-red-700 border border-red-200' },
      in_progress: { label: '● In Progress', cls: 'bg-blue-50 text-blue-700 border border-blue-200' },
      pending:     { label: '○ Pending',      cls: 'bg-amber-50 text-amber-700 border border-amber-200' },
    };
    const s = map[status] ?? map['pending'];
    return (
      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${s.cls}`}>
        {s.label}
      </span>
    );
  };

  const truncate = (val: any, len = 20) => {
    const str = val?.toString() ?? '';
    if (!str) return '—';
    return str.length > len ? str.slice(0, len) + '…' : str;
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return dateStr;
    }
  };

  const toHref = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

  const renderSummary = (o: any, onEdit?: () => void) => {
    const sections = [
      {
        title: 'Customer', icon: User,
        fields: [
          { label: 'Customer Name', value: o.customer_name, full: true },
          { label: 'Phone', value: o.phone },
          { label: 'Email', value: o.email },
        ],
      },
      {
        title: 'Service', icon: ClipboardList,
        fields: [
          { label: 'Type of Service', value: o.type_of_service, full: true },
          { label: 'Schedule Date', value: formatDate(o.scheduled_date) },
          { label: 'Order Date', value: formatDate(o.order_date) },
        ],
      },
      {
        title: 'Order & Product', icon: Package,
        fields: [
          { label: 'Order ID', value: o.order_id },
          { label: 'Service Company', value: o.service_company },
          { label: 'Invoice No', value: o.invoice_no },
          { label: 'Invoice Date', value: formatDate(o.invoice_date) },
          { label: 'SKU', value: o.sku },
          { label: 'Quantity', value: o.quantity },
          { label: 'Product Name', value: o.product_name, full: true },
          { label: 'Product Link', value: o.product_link, full: true, link: true },
        ],
      },
      {
        title: 'Delivery Address', icon: MapPin,
        fields: [
          { label: 'Address', value: o.address, full: true },
          { label: 'City', value: o.city },
          { label: 'State', value: o.state },
          { label: 'Pincode', value: o.pincode },
          { label: 'Landmark', value: o.landmark },
          { label: 'Location Details', value: o.location_details, full: true },
        ],
      },
    ];

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sections.map(({ title, icon: Icon, fields }) => (
            <div key={title} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50/70">
                <div className="flex items-center gap-2">
                  <Icon size={15} className="text-[#4E9A2E]" />
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">{title}</h4>
                </div>
                {onEdit && (
                  <button type="button" onClick={onEdit} className="flex items-center gap-1 text-xs font-semibold text-[#4E9A2E] hover:underline">
                    <Edit2 size={12} /> Edit
                  </button>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4">
                {fields.map(({ label, value, full, link }: any) => (
                  <div key={label} className={full ? 'col-span-2' : ''}>
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">{label}</dt>
                    <dd className="mt-0.5 text-sm font-medium text-gray-900 break-words">
                      {link && value ? (
                        <a href={toHref(String(value))} target="_blank" rel="noopener noreferrer" className="text-[#4E9A2E] hover:underline break-all">
                          {value}
                        </a>
                      ) : (value !== undefined && value !== null && value !== '' ? value : <span className="text-gray-300">—</span>)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        {o.remarks && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 mb-1.5">Remarks / Special Comments</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{o.remarks}</p>
          </div>
        )}
      </div>
    );
  };

  const renderIdTiles = (o: any) => (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {[
        { label: 'Job ID', value: o.job_id },
        { label: 'Order ID', value: o.order_id },
        { label: 'Invoice No', value: o.invoice_no },
      ].map(({ label, value }) => (
        <div key={label} className="bg-white rounded-xl border border-gray-200 px-3.5 py-3 shadow-sm min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">{label}</p>
          <p className="mt-1 text-sm font-bold text-gray-900 truncate" title={value || ''}>{value || '—'}</p>
        </div>
      ))}
      <div className="bg-white rounded-xl border border-gray-200 px-3.5 py-3 shadow-sm">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 mb-1">Status</p>
        <StatusBadge status={o.status || 'pending'} />
      </div>
    </div>
  );

  if (!authChecked) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-gray-50 flex flex-col items-center justify-center text-gray-500 font-medium">
        <div className="w-10 h-10 border-4 border-gray-200 border-t-[#8ED26B] rounded-full animate-spin mb-3" />
        Loading your workspace...
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <ClientPageHeader
          title="Furniture Orders"
          subtitle={<>Welcome back, <span className="font-semibold text-gray-700">{clientData?.full_name?.split(' ')[0] || 'Client'}</span> — create, manage and track your furniture service orders</>}
          actions={
            <>
            {uploading && (
              <span className="text-xs text-gray-500 flex items-center gap-1.5 bg-gray-100 px-3 py-2 rounded-lg border border-gray-200">
                <Loader2 size={14} className="animate-spin text-[#8ED26B]" /> Importing…
              </span>
            )}
            <button
              onClick={downloadSampleFormat}
              disabled={uploading}
              title="Download template format"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition shadow-sm bg-white text-gray-500 hover:bg-gray-50 border border-dashed border-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileQuestion size={15} className="text-gray-400" />
              Sample Format
            </button>
            <div className="flex flex-col items-end gap-1">
              <UploadLimitNotice variant="compact" text="Upload document under 50 MB" />
              <label className="cursor-pointer">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleFileUpload}
                  disabled={uploading}
                  className="hidden"
                />
                <span className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition shadow-sm
                  bg-white text-gray-700 hover:bg-gray-50 border border-gray-200
                  ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                  <Upload size={15} className="text-gray-400" />
                  Bulk Import (.xlsx)
                </span>
              </label>
            </div>
            <button
              onClick={handleCreateNewOrder}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#8ED26B] hover:brightness-95 shadow-sm shadow-[#8ED26B]/30 transition"
            >
              <Plus size={16} /> Create Order
            </button>
            </>
          }
        />

        {/* Generic Alerts */}
        {successMsg && (
          <div className="mb-5 flex items-center gap-3 px-4 py-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-700 font-medium">
            <CheckCircle size={16} className="flex-shrink-0" /> {successMsg}
          </div>
        )}
        {errorMsg && activeTab !== 'create' && (
          <div className="mb-5 flex items-center gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
            <AlertCircle size={16} className="flex-shrink-0" /> {errorMsg}
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          {[
            { label: 'Total Orders', value: totalOrders, icon: Package, color: 'text-[#8ED26B]', bg: 'bg-[#8ED26B]/10' },
            { label: 'Pending',      value: pendingOrders,   icon: Calendar, color: 'text-amber-600',   bg: 'bg-amber-50' },
            { label: 'Completed',    value: completedOrders, icon: Check,    color: 'text-emerald-600', bg: 'bg-emerald-50' },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="bg-white rounded-2xl px-6 py-5 border border-gray-200 shadow-sm flex items-center gap-4">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${bg}`}>
                <Icon size={20} className={color} />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{value}</p>
                <p className="text-xs text-gray-500">{label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Bulk Upload Validation Banner ── */}
        {uploadErrors.length > 0 && (
          <div className="mb-8 bg-white border border-red-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-start justify-between gap-4 px-5 py-4 bg-red-50 border-b border-red-100">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center flex-shrink-0">
                  <AlertCircle size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-red-800">
                    Upload failed — {uploadErrors.length} row{uploadErrors.length !== 1 ? 's' : ''} need{uploadErrors.length === 1 ? 's' : ''} fixing
                  </h3>
                  <p className="text-xs text-red-700 mt-0.5">
                    Nothing was imported. Fix the rows below in your Excel file and upload it again.
                  </p>
                </div>
              </div>
              <button onClick={() => setUploadErrors([])} aria-label="Dismiss" className="text-red-400 hover:text-red-700 transition">
                <X size={20} />
              </button>
            </div>

            <div className="max-h-80 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-[11px] uppercase tracking-wider text-gray-400">
                  <tr className="border-b border-gray-100">
                    <th className="px-5 py-2.5 text-left font-semibold w-24">Excel Row</th>
                    <th className="px-5 py-2.5 text-left font-semibold w-56">Order / Customer</th>
                    <th className="px-5 py-2.5 text-left font-semibold">What is wrong</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {uploadErrors.map(err => (
                    <tr key={err.row} className="align-top">
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-red-50 text-red-700 text-xs font-bold border border-red-100">Row {err.row}</span>
                      </td>
                      <td className="px-5 py-3 text-gray-700 break-words">{err.label || <span className="text-gray-300">—</span>}</td>
                      <td className="px-5 py-3">
                        <ul className="space-y-1">
                          {err.issues.map((issue, i) => (
                            <li key={i} className="flex items-start gap-1.5 text-red-700">
                              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-red-400 flex-shrink-0" />
                              <span>{issue}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {allowedServices.length > 0 && (
              <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/70 text-xs text-gray-600">
                <span className="font-semibold text-gray-700">Allowed Type of Service for your account:</span>{' '}
                {allowedServices.map(s => (
                  <span key={s} className="inline-flex items-center mr-1.5 mb-1 px-2 py-0.5 rounded-md bg-white border border-gray-200 font-medium text-gray-700">{s}</span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tabs Container */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">

          {/* Tab bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-gray-200 p-4 gap-4">
            <div className="flex items-center gap-2 px-1">
              <List size={16} className="text-[#8ED26B]" />
              <h2 className="text-sm font-bold text-gray-900">All Orders</h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#8ED26B] text-white">{filtered.length}</span>
            </div>

            {/* Status filter chips */}
            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl border border-gray-200 flex-wrap">
              {STATUS_FILTERS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setStatusFilter(id)}
                  className={`flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap
                    ${statusFilter === id
                      ? 'bg-white text-gray-900 shadow-sm border border-gray-200'
                      : 'text-gray-500 hover:text-gray-800'}`}
                >
                  <Icon size={13} /> <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* ══════════════════════════════════════════
              TAB — ORDERS LIST
          ══════════════════════════════════════════ */}
          {(
            <div>
              {/* Search bar */}
              <div className="p-4 sm:p-5 border-b border-gray-100">
                <div className="relative max-w-md">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search orders by Job ID, name, email…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-900 outline-none focus:border-[#8ED26B] focus:ring-2 focus:ring-[#8ED26B]/20 transition"
                  />
                </div>
              </div>

              {/* Table — Desktop view */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-xs font-bold text-gray-500 uppercase tracking-wide border-b border-gray-200">
                      {ORDER_TABLE_COLUMNS.map(col => (
                        <th key={col.key} className="px-4 py-3 whitespace-nowrap">{col.label}</th>
                      ))}
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={ORDER_TABLE_COLUMNS.length + 1} className="px-5 py-16 text-center text-gray-400">
                          <Package size={36} className="mx-auto mb-3 text-gray-200" />
                          <p className="font-medium">No orders found</p>
                          <button
                            onClick={handleCreateNewOrder}
                            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8ED26B] text-white text-sm font-semibold hover:brightness-95 transition"
                          >
                            <Plus size={15} /> Create First Order
                          </button>
                        </td>
                      </tr>
                    ) : filtered.map((order) => (
                      <tr key={order.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        {ORDER_TABLE_COLUMNS.map(col => (
                          <td key={col.key} className="px-4 py-3">
                            {col.key === 'status' ? (
                              <StatusBadge status={order.status} />
                            ) : col.key === 'scheduled_date' ? (
                              <span className="text-xs text-gray-700">{formatDate(order[col.key])}</span>
                            ) : col.key === 'customer_name' ? (
                              <div className="text-xs">
                                <p className="font-semibold text-gray-900">
                                  {truncate(order[col.key])}
                                </p>
                                <p className="text-gray-500">{truncate(order.email, 24)}</p>
                              </div>
                            ): (
                              <span className="text-xs text-gray-700 block truncate" title={order[col.key]?.toString()}>
                                {truncate(order[col.key])}
                              </span>
                            )}
                          </td>
                        ))}
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setViewOrder(order)}
                              title="View"
                              className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-100 hover:bg-blue-50 text-gray-500 hover:text-blue-600 transition"
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              onClick={() => startEdit(order)}
                              title="Edit"
                              className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-100 hover:bg-[#8ED26B]/10 text-gray-500 hover:text-[#8ED26B] transition"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => handleDelete(order.id)}
                              title="Delete"
                              className="w-8 h-8 flex items-center justify-center rounded-lg bg-gray-100 hover:bg-red-50 text-gray-500 hover:text-red-600 transition"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Card view — Mobile */}
              <div className="sm:hidden divide-y divide-gray-100">
                {filtered.length === 0 ? (
                  <div className="px-4 py-16 text-center text-gray-400">
                    <Package size={36} className="mx-auto mb-3 text-gray-200" />
                    <p className="font-medium">No orders found</p>
                    <button
                      onClick={handleCreateNewOrder}
                      className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8ED26B] text-white text-sm font-semibold hover:brightness-95 transition"
                    >
                      <Plus size={15} /> Create First Order
                    </button>
                  </div>
                ) : filtered.map((order) => (
                  <div key={order.id} className="p-4 hover:bg-gray-50 transition-colors">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-[#8ED26B]">{order.job_id || order.order_id}</p>
                        <p className="text-sm font-semibold text-gray-900 truncate">
                          {order.customer_name}
                        </p>
                        <p className="text-xs text-gray-500 truncate">{order.email}</p>
                      </div>
                      <StatusBadge status={order.status} />
                    </div>
                    <div className="space-y-1.5 mb-3">
                      <p className="text-xs text-gray-600"><span className="font-semibold">Product:</span> {truncate(order.product_name)}</p>
                      <p className="text-xs text-gray-600"><span className="font-semibold">Service:</span> {truncate(order.type_of_service, 30)}</p>
                      <p className="text-xs text-gray-600"><span className="font-semibold">Date:</span> {formatDate(order.scheduled_date)}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setViewOrder(order)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gray-100 hover:bg-blue-50 text-gray-600 hover:text-blue-600 text-xs font-semibold transition"
                      >
                        <Eye size={14} /> View
                      </button>
                      <button
                        onClick={() => startEdit(order)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gray-100 hover:bg-[#8ED26B]/10 text-gray-600 hover:text-[#8ED26B] text-xs font-semibold transition"
                      >
                        <Edit2 size={14} /> Edit
                      </button>
                      <button
                        onClick={() => handleDelete(order.id)}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gray-100 hover:bg-red-50 text-gray-600 hover:text-red-600 text-xs font-semibold transition"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Row count footer */}
              {filtered.length > 0 && (
                <div className="px-4 sm:px-5 py-3 border-t border-gray-100 text-xs text-gray-400 font-medium">
                  Showing {filtered.length} of {orders.length} order{orders.length !== 1 ? 's' : ''}
                </div>
              )}
            </div>
          )}

        </div>
      </div>

      {/* ══ Create / Edit Order Popup ══ */}
      {activeTab === 'create' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-900/50 backdrop-blur-sm sm:p-4"
          onMouseDown={e => { if (e.target === e.currentTarget && !saving) closeModal(); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full sm:max-w-4xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[96vh] sm:max-h-[92vh] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 sm:px-7 pt-5 pb-4 border-b border-gray-100 bg-gradient-to-r from-[#8ED26B]/15 via-white to-white">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm text-white ${formStep === 'success' ? 'bg-emerald-500' : 'bg-[#8ED26B]'}`}>
                    {formStep === 'success' ? <CheckCircle size={20} /> : editingOrder ? <Edit2 size={20} /> : <FilePlus size={20} />}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-gray-900 truncate">
                      {formStep === 'success'
                        ? 'Order Created'
                        : editingOrder ? `Edit Order — ${editingOrder.customer_name || ''}` : 'Create New Order'}
                    </h2>
                    <p className="text-xs text-gray-500 truncate">
                      {formStep === 'form' && 'Fill in the order details. Fields marked * are required.'}
                      {formStep === 'review' && 'Check everything below before you confirm.'}
                      {formStep === 'success' && 'Your order has been placed successfully.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {formStep !== 'success' && (
                    <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs text-gray-500">
                      <span className="font-semibold text-gray-400 uppercase tracking-wider text-[10px]">Job ID</span>
                      <span className="font-bold text-gray-700">{formData.job_id || 'Assigned on save'}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={closeModal}
                    disabled={saving}
                    aria-label="Close"
                    className="w-9 h-9 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition disabled:opacity-40"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Stepper */}
              {formStep !== 'success' && (
                <div className="flex items-center gap-3 mt-4 text-xs font-semibold">
                  <div className="flex items-center gap-2 text-gray-900">
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${formStep === 'review' ? 'bg-[#8ED26B] text-white' : 'bg-gray-900 text-white'}`}>
                      {formStep === 'review' ? <Check size={12} /> : '1'}
                    </span>
                    {editingOrder ? 'Edit Details' : 'Order Details'}
                  </div>
                  <div className={`h-px w-10 sm:w-16 ${formStep === 'review' ? 'bg-[#8ED26B]' : 'bg-gray-200'}`} />
                  <div className={`flex items-center gap-2 ${formStep === 'review' ? 'text-gray-900' : 'text-gray-400'}`}>
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${formStep === 'review' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-400'}`}>2</span>
                    Review &amp; Confirm
                  </div>
                </div>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5 sm:py-6 bg-gray-50/70">

              {/* STEP 1 — FORM */}
              {formStep === 'form' && (
                <div className="space-y-5">
                  <FormSection icon={User} title="Customer Details" subtitle="Who will receive this order">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <FieldLabel required>Customer Name</FieldLabel>
                        <input
                          type="text"
                          placeholder="e.g. Rahul Sharma"
                          value={formData.customer_name}
                          onChange={e => {
                            const val = e.target.value;
                            setField('customer_name', val);
                            if (val.length > 2) handleCustomerSelect(val);
                          }}
                          className={fieldCls('customer_name')}
                        />
                      </div>
                      <div>
                        <FieldLabel required>Phone Number</FieldLabel>
                        <input
                          type="tel"
                          inputMode="tel"
                          placeholder="10-digit mobile number"
                          value={formData.phone}
                          onChange={e => setField('phone', e.target.value)}
                          className={fieldCls('phone')}
                        />
                      </div>
                      <div>
                        <FieldLabel hint="Optional">Email</FieldLabel>
                        <input
                          type="email"
                          placeholder="name@example.com"
                          value={formData.email}
                          onChange={e => setField('email', e.target.value)}
                          className={fieldCls('email')}
                        />
                      </div>
                    </div>
                  </FormSection>

                  <FormSection icon={Package} title="Order & Product" subtitle="Order reference and product information">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <FieldLabel required>Order Date</FieldLabel>
                        <input
                          type="date"
                          value={formData.order_date}
                          onChange={e => setField('order_date', e.target.value)}
                          className={fieldCls('order_date')}
                        />
                      </div>
                      <div>
                        <FieldLabel required hint="Auto · editable">Order ID</FieldLabel>
                        <input
                          type="text"
                          placeholder="Auto-generated"
                          value={formData.order_id}
                          onChange={e => setField('order_id', e.target.value)}
                          className={fieldCls('order_id', 'font-medium')}
                        />
                      </div>
                      <div>
                        <FieldLabel hint="Auto">Invoice No</FieldLabel>
                        <input type="text" value={formData.invoice_no} readOnly placeholder="Generated on save" className={readonlyCls} />
                      </div>
                      <div>
                        <FieldLabel hint="Auto">Invoice Date</FieldLabel>
                        <input type="date" value={formData.invoice_date} readOnly className={readonlyCls} />
                      </div>

                      <div className="sm:col-span-2 border-t border-dashed border-gray-200 my-1" />

                      <div className="sm:col-span-2">
                        <FieldLabel required>Service Company</FieldLabel>
                        <input
                          type="text"
                          placeholder="Enter service company"
                          value={formData.service_company}
                          onChange={e => setField('service_company', e.target.value)}
                          className={fieldCls('service_company')}
                        />
                      </div>
                      <div>
                        <FieldLabel required>SKU</FieldLabel>
                        <input
                          type="text"
                          placeholder="e.g. SKU-001"
                          value={formData.sku}
                          onChange={e => setField('sku', e.target.value)}
                          className={fieldCls('sku')}
                        />
                      </div>
                      <div>
                        <FieldLabel required>Quantity</FieldLabel>
                        <input
                          type="number"
                          min="1"
                          placeholder="1"
                          value={formData.quantity}
                          onChange={e => {
                            const val = e.target.value;
                            setField('quantity', val === '' ? '' : Math.max(1, parseInt(val) || 1).toString());
                          }}
                          className={fieldCls('quantity')}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel required>Product Name</FieldLabel>
                        <input
                          type="text"
                          placeholder="e.g. 3-Seater Fabric Sofa"
                          value={formData.product_name}
                          onChange={e => setField('product_name', e.target.value)}
                          className={fieldCls('product_name')}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel hint="Optional">Product Link</FieldLabel>
                        <input
                          type="url"
                          placeholder="https://"
                          value={formData.product_link}
                          onChange={e => setField('product_link', e.target.value)}
                          className={fieldCls('product_link')}
                        />
                      </div>
                    </div>
                  </FormSection>

                  <FormSection icon={MapPin} title="Delivery Address" subtitle="Where the service will take place">
                    <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                      <div className="sm:col-span-6">
                        <FieldLabel required>Address</FieldLabel>
                        <input
                          type="text"
                          placeholder="House / flat no., street, area"
                          value={formData.address}
                          onChange={e => setField('address', e.target.value)}
                          className={fieldCls('address')}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel required>City</FieldLabel>
                        <input type="text" placeholder="City" value={formData.city} onChange={e => setField('city', e.target.value)} className={fieldCls('city')} />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel required>State</FieldLabel>
                        <input type="text" placeholder="State" value={formData.state} onChange={e => setField('state', e.target.value)} className={fieldCls('state')} />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel required>Pincode</FieldLabel>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="6-digit pincode"
                          value={formData.pincode}
                          onChange={e => setField('pincode', e.target.value.replace(/\D/g, ''))}
                          className={fieldCls('pincode')}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <FieldLabel hint="Optional">Landmark</FieldLabel>
                        <input type="text" placeholder="e.g. Near Metro Station" value={formData.landmark} onChange={e => setField('landmark', e.target.value)} className={fieldCls('landmark')} />
                      </div>
                      <div className="sm:col-span-3">
                        <FieldLabel hint="Optional">Location Details</FieldLabel>
                        <input type="text" placeholder="e.g. 3rd floor, no lift" value={formData.location_details} onChange={e => setField('location_details', e.target.value)} className={fieldCls('location_details')} />
                      </div>
                    </div>
                  </FormSection>

                  <FormSection icon={ClipboardList} title="Service Details" subtitle="What needs to be done and when">
                    <FieldLabel required hint="Select one">Type of Service</FieldLabel>
                    <div
                      role="radiogroup"
                      aria-label="Type of Service"
                      className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 rounded-xl ${missingKeys.includes('type_of_service') ? 'p-2 ring-2 ring-red-100 bg-red-50/40' : ''}`}
                    >
                      {servicesLoaded && allowedServices.length === 0 && (
                        <div className="sm:col-span-2 lg:col-span-3 flex items-start gap-2 px-3.5 py-3 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-800">
                          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
                          No service types are assigned to your account yet. Please contact the admin.
                        </div>
                      )}
                      {allowedServices.map(service => {
                        const selected = formData.type_of_service === service;
                        return (
                          <label
                            key={service}
                            className={`flex items-center gap-3 px-3.5 py-3 rounded-xl border cursor-pointer transition text-sm focus-within:ring-2 focus-within:ring-[#8ED26B]/30
                              ${selected
                                ? 'border-[#8ED26B] bg-[#8ED26B]/10 ring-1 ring-[#8ED26B] text-gray-900 font-semibold'
                                : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'}`}
                          >
                            <input
                              type="radio"
                              name="type_of_service"
                              value={service}
                              checked={selected}
                              onChange={() => handleServiceTypeChange(service)}
                              className="sr-only"
                            />
                            <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition ${selected ? 'border-[#8ED26B]' : 'border-gray-300'}`}>
                              {selected && <span className="w-2 h-2 rounded-full bg-[#8ED26B]" />}
                            </span>
                            {service}
                          </label>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                      <div>
                        <FieldLabel required>Schedule Date</FieldLabel>
                        <input
                          type="date"
                          value={formData.scheduled_date}
                          onChange={e => setField('scheduled_date', e.target.value)}
                          className={fieldCls('scheduled_date')}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <FieldLabel hint="Optional">Remarks / Special Comments</FieldLabel>
                        <textarea
                          placeholder="Anything our team should know (e.g. handle with care, call before arriving)"
                          value={formData.remarks}
                          onChange={e => setField('remarks', e.target.value)}
                          rows={3}
                          className={fieldCls('remarks', 'resize-none')}
                        />
                      </div>
                    </div>
                  </FormSection>
                </div>
              )}

              {/* STEP 2 — REVIEW */}
              {formStep === 'review' && (
                <div className="space-y-5">
                  <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                    <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold">Please review before confirming</p>
                      <p className="text-xs text-amber-700 mt-0.5">Make sure the details are correct. Click Edit on any section to change it.</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { label: 'Type of Service', value: formData.type_of_service, icon: ClipboardList },
                      { label: 'Schedule Date', value: formatDate(formData.scheduled_date), icon: Calendar },
                      { label: 'Customer', value: formData.customer_name, icon: User },
                    ].map(({ label, value, icon: Icon }) => (
                      <div key={label} className="flex items-center gap-3 bg-white rounded-xl border border-[#8ED26B]/40 px-4 py-3 shadow-sm min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#8ED26B]/15 text-[#4E9A2E] flex items-center justify-center flex-shrink-0">
                          <Icon size={16} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">{label}</p>
                          <p className="text-sm font-bold text-gray-900 truncate">{value || '—'}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {renderSummary(formData, () => { setErrorMsg(''); setFormStep('form'); })}
                </div>
              )}

              {/* STEP 3 — SUCCESS */}
              {formStep === 'success' && createdOrder && (
                <div className="space-y-6">
                  <div className="text-center pt-2">
                    <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mb-4">
                      <div className="w-12 h-12 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30">
                        <Check size={26} strokeWidth={3} />
                      </div>
                    </div>
                    <h3 className="text-xl font-bold text-gray-900">Order created successfully!</h3>
                    <p className="text-sm text-gray-500 mt-1">
                      {createdOrder.type_of_service} for <span className="font-semibold text-gray-700">{createdOrder.customer_name}</span>
                      {createdOrder.scheduled_date ? <> on <span className="font-semibold text-gray-700">{formatDate(createdOrder.scheduled_date)}</span></> : null}
                    </p>
                  </div>
                  {renderIdTiles(createdOrder)}
                  {renderSummary(createdOrder)}
                </div>
              )}
            </div>

            {/* Error inside popup */}
            {errorMsg && formStep !== 'success' && (
              <div className="mx-4 sm:mx-7 mt-3 flex items-start gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                <AlertCircle size={16} className="flex-shrink-0 mt-0.5" /> <span>{errorMsg}</span>
              </div>
            )}

            {/* Footer */}
            <div className="px-4 sm:px-7 py-4 border-t border-gray-100 bg-white flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              {formStep === 'form' && (
                <>
                  <p className="hidden sm:block text-xs text-gray-400"><span className="text-red-500">*</span> Required fields</p>
                  <div className="flex flex-col-reverse sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="px-6 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-semibold hover:bg-gray-50 bg-white transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleReview}
                      className="px-6 py-2.5 rounded-xl text-white text-sm font-bold bg-[#8ED26B] hover:brightness-95 shadow-sm shadow-[#8ED26B]/30 transition flex items-center justify-center gap-1.5"
                    >
                      Review {editingOrder ? 'Changes' : 'Order'} <ChevronRight size={16} />
                    </button>
                  </div>
                </>
              )}

              {formStep === 'review' && (
                <>
                  <button
                    type="button"
                    onClick={() => { setErrorMsg(''); setFormStep('form'); }}
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-semibold hover:bg-gray-50 bg-white transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <ChevronLeft size={16} /> Back to Edit
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="px-7 py-2.5 rounded-xl text-white text-sm font-bold bg-[#8ED26B] hover:brightness-95 shadow-sm shadow-[#8ED26B]/30 transition flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {saving
                      ? <><Loader2 size={16} className="animate-spin" /> Saving…</>
                      : <><Check size={16} /> {editingOrder ? 'Confirm & Save' : 'Confirm & Create Order'}</>}
                  </button>
                </>
              )}

              {formStep === 'success' && (
                <>
                  <button
                    type="button"
                    onClick={handleCreateNewOrder}
                    className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-semibold hover:bg-gray-50 bg-white transition flex items-center justify-center gap-1.5"
                  >
                    <Plus size={16} /> Create Another Order
                  </button>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="px-8 py-2.5 rounded-xl text-white text-sm font-bold bg-[#8ED26B] hover:brightness-95 shadow-sm shadow-[#8ED26B]/30 transition"
                  >
                    Done
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ View Order Popup ══ */}
      {viewOrder && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-900/50 backdrop-blur-sm sm:p-4"
          onMouseDown={e => { if (e.target === e.currentTarget) setViewOrder(null); }}
        >
          <div role="dialog" aria-modal="true" className="w-full sm:max-w-3xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[96vh] sm:max-h-[92vh] overflow-hidden">
            <div className="px-5 sm:px-7 py-4 border-b border-gray-100 bg-gradient-to-r from-[#8ED26B]/15 via-white to-white flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#8ED26B] text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <Eye size={20} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-gray-900 truncate">{viewOrder.job_id || viewOrder.order_id}</h2>
                  <p className="text-xs text-gray-500 truncate">
                    {viewOrder.customer_name}{viewOrder.type_of_service ? ` · ${viewOrder.type_of_service}` : ''}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setViewOrder(null)}
                aria-label="Close"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition flex-shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5 sm:py-6 bg-gray-50/70 space-y-5">
              {renderIdTiles(viewOrder)}
              {renderSummary(viewOrder)}
            </div>

            <div className="px-4 sm:px-7 py-4 border-t border-gray-100 bg-white flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                onClick={() => setViewOrder(null)}
                className="px-6 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-semibold hover:bg-gray-50 bg-white transition"
              >
                Close
              </button>
              <button
                onClick={() => { startEdit(viewOrder); setViewOrder(null); }}
                className="px-6 py-2.5 rounded-xl text-white text-sm font-bold bg-[#8ED26B] hover:brightness-95 shadow-sm transition flex items-center justify-center gap-2"
              >
                <Edit2 size={15} /> Edit Order
              </button>
            </div>
          </div>
        </div>
      )}

      {FileUploadModals}

      <style jsx global>{`
        html, body {
          color-scheme: light;
        }
      `}</style>
    </div>
  );
}

// ── 3. Main Export wrapped in Suspense (Required by Next.js for URL params) ──
export default function ClientOrdersPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[calc(100vh-4rem)] bg-gray-50 flex flex-col items-center justify-center text-gray-500 font-medium">
        <div className="w-10 h-10 border-4 border-gray-200 border-t-[#8ED26B] rounded-full animate-spin mb-3" />
        Loading module...
      </div>
    }>
      <ClientOrdersContent />
    </Suspense>
  );
}