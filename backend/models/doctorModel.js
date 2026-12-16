import mongoose from "mongoose";

const { Schema } = mongoose

const addressSchema = new Schema({
    line1:{type:String,trim:true,default:''},
    line2:{type:String,trim:true,default:''},
    city:{type:String,trim:true,default:''},
    state:{type:String,trim:true,default:''},
    pincode:{type:String,trim:true,default:''}
},{_id:false})

const doctorSchema=new mongoose.Schema({

    // Link to the authentication account in the user collection.
    user:{
        type:Schema.Types.ObjectId,
        ref:'user',
        unique:true,
        sparse:true,
        index:true
    },
    name:{
        type:String,
        required:true,
        trim:true
    },
    email:{
        type:String,
        required:true,
        unique:true,
        lowercase:true,
        trim:true,
        index:true
    },
    // Legacy field retained for doctors created by the old admin flow.
    // New accounts authenticate through the user collection only.
    password:{
        type:String,
        select:false
    },
    image:{
        type:String,
        default:''
    },
    speciality:{
        type:String,
        required:true,
        enum:['General physician','Gynecologist','Dermatologist','Pediatricians','Neurologist','Gastroenterologist']
    },
    degree:{
        type:String,
        required:true,
        trim:true
    },
    experience:{
        type:String,
        required:true,
        trim:true
    },
    about:{
        type:String,
        required:true,
        trim:true
    },
    available:{
        type:Boolean,
        default:false
    },
    fee:{
        type:Number,
        required:true,
        min:0
    },
    address:{
        type:addressSchema,
        default:()=>({})
    },
    date:{
        type:Number,
        default:Date.now
    },
    slots_booked:{
        type:Object,
        default:()=>({})
    },
    verification:{
        status:{
            type:String,
            enum:['pending','approved','rejected'],
            default:'pending'
        },
        reviewedBy:{
            type:Schema.Types.ObjectId,
            ref:'user'
        },
        reviewedAt:{
            type:Date
        },
        notes:{
            type:String,
            default:''
        }
    }

},{minimize:false,timestamps:true})

const doctorModel=mongoose.models.doctor || mongoose.model('doctor',doctorSchema)

export default doctorModel
