
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useState, useMemo, useEffect, useCallback } from "react";
import { Loader2, PlusCircle, MoreHorizontal, Edit, Trash2, Eye, EyeOff, User, UserPlus, Key } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, setDoc, runTransaction } from "firebase/firestore";
import { db, auth, getUserCreationAuth } from "@/lib/firebase";
import { intentarReservarCodigoCorporativo } from "@/lib/codificacion-corporativa";
import { useAuth } from "@/hooks/use-auth";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { createUserWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";

const userSchema = z.object({
  id: z.string().optional(),
  displayName: z.string().min(2, "El nombre es requerido."),
  email: z.string().email("Correo electrónico inválido."),
  password: z.string().min(6, "La contraseña debe tener al menos 6 caracteres.").optional().or(z.literal('')),
  role: z.enum(["admin", "employee"], { required_error: "Debe seleccionar un rol." }),
  jobTitle: z.string().optional(),
  department: z.string().optional(),
  permissions: z.array(z.string()).optional(),
}).refine((data) => {
    if (!data.id && (!data.password || data.password.length < 6)) {
        return false;
    }
    return true;
}, {
    message: "La contraseña es requerida y debe tener al menos 6 caracteres.",
    path: ["password"],
});


type UserProfile = {
    uid: string;
    displayName: string;
    email: string;
    role: "admin" | "employee";
    jobTitle?: string;
    department?: string;
    permissions: { [key: string]: boolean };
    createdAt: any;
    userCode: string;
    codigoCorporativo?: string;
    claveNumerica?: string;
    empresa?: "LBF" | "CLF";
    quoteCounter: number;
    purchaseOrderCounter: number;
};

export default function UsersPage() {
    const { user: adminUser, isLoading: authIsLoading } = useAuth();
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
    const { toast } = useToast();

    useEffect(() => {
        if (!adminUser) return;
        setIsLoading(true);
        const usersQuery = collection(db, "users");
        const unsubscribe = onSnapshot(usersQuery, (snapshot) => {
            const data = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as UserProfile));
            setUsers(data);
            setIsLoading(false);
        }, (error) => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'users', operation: 'list' }));
            toast({ title: "Error de Permisos", description: "No tienes permiso para ver los usuarios.", variant: "destructive" });
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [adminUser, toast]);

    const handlePasswordReset = useCallback(async (email: string) => {
        try {
            await sendPasswordResetEmail(auth, email);
            toast({
                title: "Correo de Reinicio Enviado",
                description: `Se ha enviado un enlace para reiniciar la contraseña a ${email}.`,
            });
        } catch (error: any) {
            console.error("Error sending password reset email:", error);
            toast({
                title: "Error al enviar correo",
                description: "No se pudo enviar el correo de reinicio de contraseña.",
                variant: "destructive",
            });
        }
    }, [toast]);

    const handleSaveUser = useCallback(async (data: z.infer<typeof userSchema>): Promise<{ success: boolean; errorField?: "email" | "password"; errorMessage?: string }> => {
        if (data.id) { // UPDATE
            const userDocRef = doc(db, "users", data.id);
            const { password, id, ...updateData } = data;
            
            const finalPermissions = data.role === 'admin' ? {} : (data.permissions || []).reduce((acc, p) => ({ ...acc, [p]: true }), {});
    
            const payload = { ...updateData, permissions: finalPermissions };
    
            try {
                await updateDoc(userDocRef, payload);
                toast({ title: "Usuario Actualizado", description: `El perfil de ${data.displayName} ha sido actualizado.` });
                setIsFormOpen(false);
                setSelectedUser(null);
                return { success: true };
            } catch (serverError) {
                errorEmitter.emit('permission-error', new FirestorePermissionError({
                    path: userDocRef.path,
                    operation: 'update',
                    requestResourceData: payload,
                }));
                return { success: false, errorMessage: "Error al actualizar los datos en Firestore." };
            }
        } else { // CREATE
            if (!data.password) {
                toast({ title: "Error", description: "La contraseña es requerida para nuevos usuarios.", variant: "destructive" });
                return { success: false, errorField: "password", errorMessage: "La contraseña es requerida." };
            }

            let userCredential;
            const userCreationAuth = getUserCreationAuth();
            try {
                userCredential = await createUserWithEmailAndPassword(userCreationAuth, data.email, data.password);
            } catch (error: any) {
                let description = "No se pudo crear el usuario.";
                let field: "email" | "password" = "email";
                if (error.code === 'auth/email-already-in-use') {
                    description = "Este correo electrónico ya está registrado en el sistema.";
                } else if (error.code === 'auth/weak-password') {
                    description = "La contraseña es muy débil (mínimo 6 caracteres).";
                    field = "password";
                } else if (error.code === 'auth/invalid-email') {
                    description = "El formato del correo electrónico no es válido.";
                }
                toast({ title: "Error de autenticación", description, variant: "destructive" });
                return { success: false, errorField: field, errorMessage: description }; 
            }
            
            const newUser = userCredential.user;
            const finalPermissions = data.role === 'admin' ? {} : (data.permissions || []).reduce((acc, p) => ({ ...acc, [p]: true }), {});
            
            const userCounterRef = doc(db, "counters", "users");
            const userDocRef = doc(db, "users", newUser.uid);

            try {
                const codCorp = await intentarReservarCodigoCorporativo(db, "PER", { empresa: "LBF" });
                await runTransaction(db, async (transaction) => {
                    const counterDoc = await transaction.get(userCounterRef);
                    let newUserCodeNumber = 1;
                    if (counterDoc.exists() && counterDoc.data().lastNumber) {
                        newUserCodeNumber = counterDoc.data().lastNumber + 1;
                    }
                    
                    transaction.set(userCounterRef, { lastNumber: newUserCodeNumber }, { merge: true });
            
                    const userCode = String(newUserCodeNumber).padStart(2, '0');
                    
                    const userData = {
                        uid: newUser.uid,
                        displayName: data.displayName,
                        email: data.email,
                        role: data.role,
                        jobTitle: data.jobTitle || "",
                        department: data.department || "",
                        permissions: finalPermissions,
                        createdAt: serverTimestamp(),
                        userCode: userCode,
                        ...(codCorp
                            ? {
                                  codigoCorporativo: codCorp.codigoCorporativo,
                                  claveNumerica: codCorp.claveNumerica,
                                  empresa: codCorp.empresa,
                              }
                            : {}),
                        quoteCounter: 0,
                        purchaseOrderCounter: 0
                    };
            
                    transaction.set(userDocRef, userData);
                });

                await userCreationAuth.signOut();
                toast({ title: "Usuario Creado", description: `La cuenta para ${data.email} ha sido creada.` });
                setIsFormOpen(false);
                setSelectedUser(null);
                return { success: true };
            } catch (serverError) {
                 errorEmitter.emit('permission-error', new FirestorePermissionError({
                    path: userDocRef.path,
                    operation: 'create',
                    requestResourceData: {},
                }));
                return { success: false, errorMessage: "Error al registrar el perfil en la base de datos." };
            }
        }
    }, [toast]);
    
    const columns: ColumnDef<UserProfile>[] = useMemo(() => [
        { accessorKey: "displayName", header: "Nombre" },
        { 
          accessorKey: "jobTitle", 
          header: "Puesto / Rol",
          cell: ({ row }) => (
            <span className="font-medium text-foreground">{row.original.jobTitle || "—"}</span>
          )
        },
        { 
          accessorKey: "department", 
          header: "Departamento",
          cell: ({ row }) => (
            <span className="text-muted-foreground">{row.original.department || "—"}</span>
          )
        },
        { accessorKey: "email", header: "Correo" },
        { 
          accessorKey: "role", 
          header: "Tipo Acceso",
          cell: ({ row }) => (
            <span className={row.original.role === "admin" ? "text-primary font-semibold" : "text-muted-foreground"}>
              {row.original.role === "admin" ? "Administrador" : "Empleado"}
            </span>
          )
        },
        {
          accessorKey: "userCode",
          header: "Código",
          cell: ({ row }) => (
            <div className="space-y-0.5">
              <span className="font-mono text-xs font-medium">{row.original.userCode || "—"}</span>
              {row.original.codigoCorporativo && (
                <div>
                  <Badge variant="outline" className="font-mono text-[10px] px-1.5 py-0 border-indigo-300 text-indigo-700 dark:border-indigo-800 dark:text-indigo-300">
                    {row.original.codigoCorporativo}
                  </Badge>
                </div>
              )}
            </div>
          ),
        },
        { id: "actions",
          cell: ({ row }) => (
              <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent>
                      <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                      <DropdownMenuItem onClick={() => { setSelectedUser(row.original); setIsFormOpen(true); }}><Edit className="mr-2 h-4 w-4"/> Editar</DropdownMenuItem>
                       <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <DropdownMenuItem onSelect={e => e.preventDefault()}><Key className="mr-2 h-4 w-4"/> Restablecer Contraseña</DropdownMenuItem>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>¿Enviar correo de restablecimiento?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                        Se enviará un correo a <strong>{row.original.email}</strong> con un enlace seguro para que el usuario pueda restablecer su contraseña.
                                    </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction onClick={() => handlePasswordReset(row.original.email)}>Enviar Correo</AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                  </DropdownMenuContent>
              </DropdownMenu>
          )
        }
    ], [handlePasswordReset]);
  
    const table = useReactTable({ data: users, columns, getCoreRowModel: getCoreRowModel() });
  
    if (isLoading && authIsLoading) {
      return <div className="flex justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>
    }

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-3">
                    <User className="w-6 h-6" />
                    <CardTitle>Control de Usuarios</CardTitle>
                </div>
                <CardDescription>Añadir, ver y gestionar los usuarios y sus permisos.</CardDescription>
            </CardHeader>
            <CardContent>
                <div className="flex justify-end mb-4">
                    <Button onClick={() => { setSelectedUser(null); setIsFormOpen(true);}}>
                        <PlusCircle className="mr-2 h-4 w-4" /> Agregar Usuario
                    </Button>
                </div>
                <div className="rounded-md border">
                    <Table>
                        <TableHeader>{table.getHeaderGroups().map(headerGroup => (<TableRow key={headerGroup.id}>{headerGroup.headers.map(header => <TableHead key={header.id}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>)}</TableRow>))}</TableHeader>
                        <TableBody>
                            {table.getRowModel().rows?.length ? (
                                table.getRowModel().rows.map(row => (
                                    <TableRow key={row.id}>{row.getVisibleCells().map(cell => (
                                        <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                                    ))}</TableRow>
                                ))
                            ) : (
                                <TableRow><TableCell colSpan={columns.length} className="h-24 text-center">No hay usuarios.</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
                 <UserFormDialog
                    isOpen={isFormOpen}
                    onOpenChange={setIsFormOpen}
                    onSave={handleSaveUser}
                    user={selectedUser}
                />
            </CardContent>
        </Card>
    );
}

interface UserFormDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (data: z.infer<typeof userSchema>) => Promise<{ success: boolean; errorField?: "email" | "password"; errorMessage?: string } | void>;
  user: UserProfile | null;
}

function UserFormDialog({ isOpen, onOpenChange, onSave, user }: UserFormDialogProps) {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const form = useForm<z.infer<typeof userSchema>>({
        resolver: zodResolver(userSchema),
        defaultValues: { role: "employee", permissions: [] }
    });

    const role = form.watch("role");

    useEffect(() => {
        if (isOpen) {
          if (user) {
            const userPermissionsArray = user.permissions
              ? Object.keys(user.permissions).filter(key => user.permissions[key as keyof typeof user.permissions])
              : [];
            form.reset({
                id: user.uid,
                displayName: user.displayName,
                email: user.email,
                role: user.role,
                jobTitle: user.jobTitle || "",
                department: user.department || "",
                permissions: userPermissionsArray,
                password: '',
            });
          } else {
            form.reset({ displayName: "", email: "", password: "", role: "employee", jobTitle: "", department: "", permissions: [] });
          }
        }
      }, [user, isOpen, form]);
    
    const handleSubmit = async (data: z.infer<typeof userSchema>) => {
        setIsSubmitting(true);
        try {
            const res = await onSave(data);
            if (res && !res.success && res.errorField && res.errorMessage) {
                form.setError(res.errorField, { type: "manual", message: res.errorMessage });
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl max-h-[85vh] p-0 flex flex-col overflow-hidden">
                <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
                    <DialogTitle className="text-xl">{user ? 'Editar Usuario' : 'Crear Nuevo Usuario'}</DialogTitle>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col flex-1 overflow-hidden">
                        <div className="space-y-5 px-6 py-4 overflow-y-auto flex-1">
                            <FormField control={form.control} name="displayName" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Nombre Completo</FormLabel>
                                    <FormControl><Input placeholder="Ej: Juan Pérez" {...field} /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <FormField control={form.control} name="jobTitle" render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Puesto / Rol Operativo</FormLabel>
                                        <FormControl><Input placeholder="Ej: Encargado, Auxiliar, Técnico, Vendedor" {...field} value={field.value || ""} /></FormControl>
                                        <FormDescription className="text-xs">Cargo o rol operativo que desempeña.</FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )} />
                                <FormField control={form.control} name="department" render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Departamento / Área</FormLabel>
                                        <FormControl><Input placeholder="Ej: HVAC, Electricidad, Refrigeración" {...field} value={field.value || ""} /></FormControl>
                                        <FormDescription className="text-xs">Área técnica o departamento asignado.</FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )} />
                            </div>

                            <FormField control={form.control} name="email" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Correo Electrónico</FormLabel>
                                    <FormControl><Input type="email" placeholder="correo@ejemplo.com" {...field} /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            
                            {!user && (
                                <FormField control={form.control} name="password" render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Contraseña</FormLabel>
                                         <FormDescription>
                                            Solo para usuarios nuevos. La contraseña debe tener al menos 6 caracteres.
                                        </FormDescription>
                                        <div className="relative">
                                            <FormControl>
                                                <Input type={showPassword ? "text" : "password"} {...field} />
                                            </FormControl>
                                            <Button type="button" variant="ghost" size="icon" className="absolute top-1/2 right-2 -translate-y-1/2 h-7 w-7 text-muted-foreground" onClick={() => setShowPassword(p => !p)}>
                                                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                            </Button>
                                        </div>
                                        <FormMessage />
                                    </FormItem>
                                )} />
                            )}
                            
                            <FormField
                                control={form.control}
                                name="role"
                                render={({ field }) => (
                                    <FormItem className="space-y-3">
                                        <FormLabel>Rol</FormLabel>
                                        <FormControl>
                                            <RadioGroup onValueChange={field.onChange} value={field.value} className="flex space-x-6">
                                                <FormItem className="flex items-center space-x-2">
                                                    <FormControl>
                                                        <RadioGroupItem value="employee" id="role-employee" />
                                                    </FormControl>
                                                    <FormLabel htmlFor="role-employee" className="font-normal cursor-pointer">Empleado</FormLabel>
                                                </FormItem>
                                                <FormItem className="flex items-center space-x-2">
                                                    <FormControl>
                                                        <RadioGroupItem value="admin" id="role-admin" />
                                                    </FormControl>
                                                    <FormLabel htmlFor="role-admin" className="font-normal cursor-pointer">Administrador</FormLabel>
                                                </FormItem>
                                            </RadioGroup>
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {role === 'employee' && (
                                <FormField
                                    control={form.control}
                                    name="permissions"
                                    render={({ field }) => {
                                        const currentPerms = field.value || [];
                                        const hasOt = currentPerms.includes('work_orders') || currentPerms.includes('work_orders_all') || currentPerms.includes('work_orders_own') || currentPerms.includes('work_orders_assigned');
                                        
                                        const otSubMode = currentPerms.includes('work_orders_all')
                                            ? 'all'
                                            : currentPerms.includes('work_orders_own')
                                            ? 'own'
                                            : 'assigned';

                                        const handleOtToggle = (checked: boolean) => {
                                            const clean = currentPerms.filter((p) => !['work_orders', 'work_orders_all', 'work_orders_own', 'work_orders_assigned'].includes(p));
                                            if (checked) {
                                                field.onChange([...clean, 'work_orders', 'work_orders_assigned']);
                                            } else {
                                                field.onChange(clean);
                                            }
                                        };

                                        const handleOtSubChange = (mode: string) => {
                                            const clean = currentPerms.filter((p) => !['work_orders', 'work_orders_all', 'work_orders_own', 'work_orders_assigned'].includes(p));
                                            if (mode === 'all') {
                                                field.onChange([...clean, 'work_orders', 'work_orders_all']);
                                            } else if (mode === 'own') {
                                                field.onChange([...clean, 'work_orders', 'work_orders_own']);
                                            } else {
                                                field.onChange([...clean, 'work_orders', 'work_orders_assigned']);
                                            }
                                        };

                                        // Cuentas por Cobrar (CxC) Granular Controls
                                        const hasCxc = currentPerms.includes('accounts_receivable') || currentPerms.includes('accounts_receivable_all') || currentPerms.includes('accounts_receivable_own') || currentPerms.includes('cuentas_por_cobrar');
                                        const cxcSubMode = currentPerms.includes('accounts_receivable_own') ? 'own' : 'all';

                                        const handleCxcToggle = (checked: boolean) => {
                                            const clean = currentPerms.filter((p) => !['accounts_receivable', 'accounts_receivable_all', 'accounts_receivable_own', 'cuentas_por_cobrar'].includes(p));
                                            if (checked) {
                                                field.onChange([...clean, 'accounts_receivable', 'accounts_receivable_all']);
                                            } else {
                                                field.onChange(clean);
                                            }
                                        };

                                        const handleCxcSubChange = (mode: string) => {
                                            const clean = currentPerms.filter((p) => !['accounts_receivable', 'accounts_receivable_all', 'accounts_receivable_own', 'cuentas_por_cobrar'].includes(p));
                                            if (mode === 'all') {
                                                field.onChange([...clean, 'accounts_receivable', 'accounts_receivable_all']);
                                            } else {
                                                field.onChange([...clean, 'accounts_receivable', 'accounts_receivable_own']);
                                            }
                                        };

                                        // Solicitudes de Compra (Portal de Materiales · Contrato v1)
                                        const prPerms = [
                                            'purchase_requests',
                                            'purchase_requests_own',
                                            'purchase_requests_encargado',
                                            'purchase_requests_all',
                                            'purchase_requests_jefe',
                                            'purchase_requests_director',
                                            'purchase_requests_direccion',
                                        ];
                                        const hasPr = currentPerms.some((p) => prPerms.includes(p));
                                        const prSubMode = currentPerms.includes('purchase_requests_encargado') || currentPerms.includes('purchase_requests_all')
                                            ? 'encargado'
                                            : currentPerms.includes('purchase_requests_direccion')
                                            ? 'direccion'
                                            : currentPerms.includes('purchase_requests_director')
                                            ? 'director'
                                            : currentPerms.includes('purchase_requests_jefe')
                                            ? 'jefe'
                                            : 'own';

                                        const handlePrToggle = (checked: boolean) => {
                                            if (checked) {
                                                const clean = currentPerms.filter((p) => !prPerms.includes(p));
                                                field.onChange([...clean, 'purchase_requests', 'purchase_requests_own']);
                                            } else {
                                                field.onChange(currentPerms.filter((p) => !prPerms.includes(p)));
                                            }
                                        };

                                        const handlePrSubChange = (mode: string) => {
                                            const clean = currentPerms.filter((p) => !prPerms.includes(p));
                                            if (mode === 'encargado') {
                                                field.onChange([...clean, 'purchase_requests', 'purchase_requests_encargado', 'purchase_requests_all']);
                                            } else if (mode === 'jefe') {
                                                field.onChange([...clean, 'purchase_requests', 'purchase_requests_jefe']);
                                            } else if (mode === 'director') {
                                                field.onChange([...clean, 'purchase_requests', 'purchase_requests_director']);
                                            } else if (mode === 'direccion') {
                                                field.onChange([...clean, 'purchase_requests', 'purchase_requests_direccion']);
                                            } else {
                                                field.onChange([...clean, 'purchase_requests', 'purchase_requests_own']);
                                            }
                                        };

                                        // Inventario / Almacén de Refacciones (Permisos granulares)
                                        const invPerms = [
                                            'spare_parts',
                                            'spare_parts_viewer',
                                            'spare_parts_coordinator',
                                            'spare_parts_manager',
                                        ];
                                        const hasInv = currentPerms.some((p) => invPerms.includes(p));
                                        const invSubMode = currentPerms.includes('spare_parts_manager')
                                            ? 'manager'
                                            : currentPerms.includes('spare_parts_coordinator')
                                            ? 'coordinator'
                                            : currentPerms.includes('spare_parts_viewer')
                                            ? 'viewer'
                                            : 'coordinator';

                                        const handleInvToggle = (checked: boolean) => {
                                            if (checked) {
                                                const clean = currentPerms.filter((p) => !invPerms.includes(p));
                                                field.onChange([...clean, 'spare_parts', 'spare_parts_viewer']);
                                            } else {
                                                field.onChange(currentPerms.filter((p) => !invPerms.includes(p)));
                                            }
                                        };

                                        const handleInvSubChange = (mode: string) => {
                                            const clean = currentPerms.filter((p) => !invPerms.includes(p));
                                            if (mode === 'manager') {
                                                field.onChange([...clean, 'spare_parts', 'spare_parts_manager']);
                                            } else if (mode === 'coordinator') {
                                                field.onChange([...clean, 'spare_parts', 'spare_parts_coordinator']);
                                            } else {
                                                field.onChange([...clean, 'spare_parts', 'spare_parts_viewer']);
                                            }
                                        };

                                        const standardModules = [
                                            { id: 'projects', label: 'Proyectos' },
                                            { id: 'quotes', label: 'Cotizaciones' },
                                            { id: 'clients', label: 'Clientes' },
                                            { id: 'suppliers', label: 'Proveedores' },
                                            { id: 'purchase_orders', label: 'Órdenes de Compra' },
                                            { id: 'flotilla', label: 'Flotilla' },
                                            { id: 'contratos', label: 'Contratos' },
                                            { id: 'comprobantes', label: 'Comprobantes XML' },
                                            { id: 'services', label: 'Servicios' },
                                            { id: 'calendar', label: 'Calendario' },
                                            { id: 'reports', label: 'Reportes' },
                                        ];

                                        return (
                                            <FormItem className="space-y-3 pt-2 border-t">
                                                <div>
                                                    <FormLabel className="text-base font-medium">Permisos de Módulo</FormLabel>
                                                    <FormDescription>
                                                        Selecciona los módulos a los que este empleado tendrá acceso y el nivel de visibilidad.
                                                    </FormDescription>
                                                </div>

                                                <div className="grid grid-cols-2 gap-4 items-start">
                                                    {standardModules.map((item) => (
                                                        <div key={item.id} className="flex flex-row items-start space-x-3 space-y-0">
                                                            <Checkbox
                                                                id={`perm-${item.id}`}
                                                                checked={currentPerms.includes(item.id)}
                                                                onCheckedChange={(checked) => {
                                                                    checked
                                                                        ? field.onChange([...currentPerms, item.id])
                                                                        : field.onChange(currentPerms.filter((v) => v !== item.id));
                                                                }}
                                                            />
                                                            <FormLabel htmlFor={`perm-${item.id}`} className="font-normal text-sm cursor-pointer">
                                                                {item.label}
                                                            </FormLabel>
                                                        </div>
                                                    ))}

                                                    {/* Cuentas por Cobrar (col-span-2) */}
                                                    <div className="col-span-2 space-y-2 pt-2 border-t mt-1">
                                                        <div className="flex flex-row items-start space-x-3 space-y-0">
                                                            <Checkbox
                                                                id="perm-accounts_receivable"
                                                                checked={hasCxc}
                                                                onCheckedChange={(checked) => handleCxcToggle(Boolean(checked))}
                                                            />
                                                            <FormLabel htmlFor="perm-accounts_receivable" className="font-medium text-sm cursor-pointer flex items-center gap-1.5">
                                                                <span>Cuentas por Cobrar</span>
                                                            </FormLabel>
                                                        </div>

                                                        {/* Sub-opciones sangradas de Cobranza */}
                                                        {hasCxc && (
                                                            <div className="pl-6 pt-2 space-y-2 border-l-2 border-primary/30 ml-2">
                                                                <RadioGroup value={cxcSubMode} onValueChange={handleCxcSubChange} className="space-y-2 text-xs">
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="all" id="cxc-sub-all" className="h-4 w-4" />
                                                                        <label htmlFor="cxc-sub-all" className="cursor-pointer font-medium text-foreground">
                                                                            Encargado de Cobranza <span className="text-muted-foreground font-normal">(Ver toda la cartera de la empresa y registrar cobros)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="own" id="cxc-sub-own" className="h-4 w-4" />
                                                                        <label htmlFor="cxc-sub-own" className="cursor-pointer font-medium text-foreground">
                                                                            Vendedor / Mis Ventas <span className="text-muted-foreground font-normal">(Ver solo cobros de mis cotizaciones aceptadas)</span>
                                                                        </label>
                                                                    </div>
                                                                </RadioGroup>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Órdenes de Trabajo (col-span-2) */}
                                                    <div className="col-span-2 space-y-2 pt-2 border-t mt-1">
                                                        <div className="flex flex-row items-start space-x-3 space-y-0">
                                                            <Checkbox
                                                                id="perm-work_orders"
                                                                checked={hasOt}
                                                                onCheckedChange={(checked) => handleOtToggle(Boolean(checked))}
                                                            />
                                                            <FormLabel htmlFor="perm-work_orders" className="font-medium text-sm cursor-pointer">
                                                                Órdenes de Trabajo
                                                            </FormLabel>
                                                        </div>

                                                        {/* Sub-opciones sangradas de OT */}
                                                        {hasOt && (
                                                            <div className="pl-6 pt-2 space-y-2 border-l-2 border-primary/30 ml-2">
                                                                <RadioGroup value={otSubMode} onValueChange={handleOtSubChange} className="space-y-2 text-xs">
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="all" id="ot-sub-all" className="h-4 w-4" />
                                                                        <label htmlFor="ot-sub-all" className="cursor-pointer font-medium text-foreground">
                                                                            Encargado <span className="text-muted-foreground font-normal">(Ver todas las OTs)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="own" id="ot-own" className="h-4 w-4" />
                                                                        <label htmlFor="ot-own" className="cursor-pointer font-medium text-foreground">
                                                                            Cotizador <span className="text-muted-foreground font-normal">(Solo mis cotizaciones)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="assigned" id="ot-assigned" className="h-4 w-4" />
                                                                        <label htmlFor="ot-assigned" className="cursor-pointer font-medium text-foreground">
                                                                            Técnico <span className="text-muted-foreground font-normal">(Solo mis asignadas)</span>
                                                                        </label>
                                                                    </div>
                                                                </RadioGroup>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Solicitudes de Compra (col-span-2) */}
                                                    <div className="col-span-2 space-y-2 pt-2 border-t mt-1">
                                                        <div className="flex flex-row items-start space-x-3 space-y-0">
                                                            <Checkbox
                                                                id="perm-purchase_requests"
                                                                checked={hasPr}
                                                                onCheckedChange={(checked) => handlePrToggle(Boolean(checked))}
                                                            />
                                                            <FormLabel htmlFor="perm-purchase_requests" className="font-medium text-sm cursor-pointer">
                                                                Solicitar Compra (Portal de Solicitudes de Material)
                                                            </FormLabel>
                                                        </div>

                                                        {hasPr && (
                                                            <div className="pl-6 pt-2 space-y-2 border-l-2 border-primary/30 ml-2">
                                                                <RadioGroup value={prSubMode} onValueChange={handlePrSubChange} className="space-y-2 text-xs">
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="own" id="pr-own" className="h-4 w-4" />
                                                                        <label htmlFor="pr-own" className="cursor-pointer font-medium text-foreground">
                                                                            Solicitante <span className="text-muted-foreground font-normal">(Crear solicitudes y ver solo las propias)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="encargado" id="pr-encargado" className="h-4 w-4" />
                                                                        <label htmlFor="pr-encargado" className="cursor-pointer font-medium text-foreground">
                                                                            Encargado de Compras <span className="text-muted-foreground font-normal">(Bandeja de Compras, Aprobaciones, Comparativas, Órdenes de Compra, Comprobantes XML, Proveedores, Contratos, Flotilla y Catálogos/Reglas)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="jefe" id="pr-jefe" className="h-4 w-4" />
                                                                        <label htmlFor="pr-jefe" className="cursor-pointer font-medium text-foreground">
                                                                            Jefe de Área <span className="text-muted-foreground font-normal">(Aprobar solicitudes técnicas de su departamento)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="director" id="pr-director" className="h-4 w-4" />
                                                                        <label htmlFor="pr-director" className="cursor-pointer font-medium text-foreground">
                                                                            Director Operativo <span className="text-muted-foreground font-normal">(Autorizar compras por monto y excepciones)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="direccion" id="pr-direccion" className="h-4 w-4" />
                                                                        <label htmlFor="pr-direccion" className="cursor-pointer font-medium text-foreground">
                                                                            Dirección General <span className="text-muted-foreground font-normal">(Autorizar compras de nivel superior)</span>
                                                                        </label>
                                                                    </div>
                                                                </RadioGroup>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Almacén e Inventario / Refacciones (col-span-2) */}
                                                    <div className="col-span-2 space-y-2 pt-2 border-t mt-1">
                                                        <div className="flex flex-row items-start space-x-3 space-y-0">
                                                            <Checkbox
                                                                id="perm-spare_parts"
                                                                checked={hasInv}
                                                                onCheckedChange={(checked) => handleInvToggle(Boolean(checked))}
                                                            />
                                                            <FormLabel htmlFor="perm-spare_parts" className="font-medium text-sm cursor-pointer">
                                                                Almacén e Inventario (Refacciones, Vales de Salida y Kardex)
                                                            </FormLabel>
                                                        </div>

                                                        {hasInv && (
                                                            <div className="pl-6 pt-2 space-y-2 border-l-2 border-primary/30 ml-2">
                                                                <RadioGroup value={invSubMode} onValueChange={handleInvSubChange} className="space-y-2 text-xs">
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="viewer" id="inv-viewer" className="h-4 w-4" />
                                                                        <label htmlFor="inv-viewer" className="cursor-pointer font-medium text-foreground">
                                                                            Auxiliar / Solo Consulta <span className="text-muted-foreground font-normal">(Consultar existencias, ubicaciones y Kardex; sin editar, sin mover stock ni ver costos)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="coordinator" id="inv-coordinator" className="h-4 w-4" />
                                                                        <label htmlFor="inv-coordinator" className="cursor-pointer font-medium text-foreground">
                                                                            Coordinador de Almacén <span className="text-muted-foreground font-normal">(Registrar Entradas, emitir Vales de Salida PDF y Devoluciones, editar ubicaciones/mínimos; sin cambiar costos ni eliminar)</span>
                                                                        </label>
                                                                    </div>
                                                                    <div className="flex items-center space-x-2">
                                                                        <RadioGroupItem value="manager" id="inv-manager" className="h-4 w-4" />
                                                                        <label htmlFor="inv-manager" className="cursor-pointer font-medium text-foreground">
                                                                            Encargado / Jefe de Almacén <span className="text-muted-foreground font-normal">(Control total: alta/edición/eliminación, costos y valuación, ajustes físicos, Excel y reportes PDF)</span>
                                                                        </label>
                                                                    </div>
                                                                </RadioGroup>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <FormMessage />
                                            </FormItem>
                                        );
                                    }}
                                />
                            )}
                        </div>

                        <DialogFooter className="p-4 px-6 bg-muted/30 border-t shrink-0 flex justify-end gap-3">
                            <DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose>
                            <Button type="submit" disabled={isSubmitting}>
                                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {user ? "Guardar Cambios" : "Crear Usuario"}
                            </Button>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    )
}

    

    

    